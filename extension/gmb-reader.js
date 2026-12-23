// Reads one Google Maps listing (opened in English) the way a person would: the details panel,
// the star breakdown and the reviews, newest first. Injected into the Maps tab by background.js.
// It must stay self-contained: it is serialized and runs inside the Maps page.
// Only visible page content is read; nothing is sent anywhere except back to the extension.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- used by background.js through importScripts
async function pgxReadListing(maxReviews) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (text) => { try { chrome.runtime.sendMessage({ type: "gmb-progress", text }); } catch { /* popup closed */ } };
  const waitFor = async (fn, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(250);
    }
    return null;
  };
  const aria = (el) => (el ? (el.getAttribute("aria-label") || "").trim() : "");
  const num = (s) => {
    const m = String(s || "").replace(/,/g, "").match(/\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  };
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const missing = [];

  // Google's "Sign in" / "Get the app" pop-ups: close them so the panel stays usable.
  const dismissDialogs = () => {
    let signInAsked = false;
    for (const d of document.querySelectorAll('[role="dialog"]')) {
      if (/sign.?in/i.test(aria(d) + " " + d.textContent.slice(0, 200))) signInAsked = true;
      for (const b of d.querySelectorAll("button")) {
        if (/^(Dismiss|Not now|No thanks|Close)$/i.test(clean(b.textContent) || aria(b))) { b.click(); break; }
      }
    }
    return signInAsked;
  };

  if (/^consent\./.test(location.hostname)) {
    return { ok: false, error: "Google asks to accept its cookie notice first. Accept it in the window that opened, then click the button again." };
  }

  say("Opening the listing…");
  const main = await waitFor(() => {
    const m = document.querySelector('div[role="main"][aria-label]');
    return m && m.querySelector("h1") ? m : null;
  }, 20000);
  if (!main) {
    if (/\/maps\/search\//.test(location.pathname) || document.querySelector('div[role="feed"]')) {
      return { ok: false, error: "Google Maps showed a list of places, not one listing. Open the right listing on Maps, copy its link into the client's Google Maps link, and try again." };
    }
    return { ok: false, error: "The Google Maps listing did not load in 20 seconds. Check the client's Google Maps link and your internet, then try again." };
  }
  dismissDialogs();
  // Signed-out visitors get a "limited view": only a few reviews, no sorting.
  const isSignedOut = () => /limited view of Google Maps/i.test(document.body.innerText)
    || !!document.querySelector('a[href*="ServiceLogin"], a[aria-label="Sign in"], button[aria-label="Sign in"]');
  const signedOut = isSignedOut();

  // ---------- Details panel ----------
  const name = clean(main.querySelector("h1").textContent);
  const ratingEl = [...main.querySelectorAll('[role="img"][aria-label]')].find((e) => /^\d(\.\d)?\s+stars?$/i.test(aria(e)));
  const countEl = [...main.querySelectorAll('[role="img"][aria-label]')].find((e) => /^[\d,]+\s+reviews?$/i.test(aria(e)));
  const rating = ratingEl ? num(aria(ratingEl)) : null;
  const reviews = countEl ? num(aria(countEl)) : (rating == null ? 0 : null);
  if (rating == null && reviews !== 0) missing.push("rating");
  const category = clean(main.querySelector('button[jsaction*="category"]')?.textContent);
  if (!category) missing.push("category");
  const address = aria(main.querySelector('[data-item-id="address"]')).replace(/^Address:\s*/i, "");
  const websiteEl = main.querySelector('a[data-item-id="authority"]');
  const website = websiteEl ? websiteEl.href : "";
  const phone = aria(main.querySelector('[data-item-id^="phone:tel:"]')).replace(/^Phone:\s*/i, "");
  const plusCode = aria(main.querySelector('[data-item-id="oloc"]')).replace(/^Plus code:\s*/i, "");
  const infoRegion = [...main.querySelectorAll('[role="region"][aria-label]')].find((r) => /^Information for/i.test(aria(r)));
  const hoursEl = main.querySelector('[aria-label="Show open hours for the week"], [aria-label="Hide open hours for the week"], img[aria-label="Hours"], [data-item-id="oh"]');
  const hoursSet = hoursEl ? "yes" : infoRegion ? "no" : "unknown";
  const claimLink = /\b(Claim this business|Own this business\?)/i.test(main.textContent);
  const idMatch = location.href.match(/!1s(0x[0-9a-f]+):(0x[0-9a-f]+)/i);
  let cid = "";
  try { if (idMatch) cid = BigInt(idMatch[2]).toString(); } catch { /* keep empty */ }
  const place = { name, category, rating, reviews, address, phone, website, plusCode, hoursSet, claimLink, cid, url: location.href.split("?")[0] };

  // ---------- Reviews ----------
  const result = { histogram: null, sortedNewest: false, signedOut, signInAsked: false, total: reviews, list: [] };
  if (!reviews) return { ok: true, place, reviews: result, missing };

  say(`Found ${name}. Opening the reviews…`);
  const tab = [...main.querySelectorAll('[role="tab"]')].find((t) => /^Reviews/i.test(aria(t) || clean(t.textContent)));
  if (!tab) {
    missing.push("reviews");
    return { ok: true, place, reviews: result, missing };
  }
  tab.click();
  const firstCard = await waitFor(() => document.querySelector("[data-review-id]"), 15000);
  if (!firstCard) {
    missing.push("reviews");
    return { ok: true, place, reviews: result, missing };
  }
  await sleep(600);
  if (dismissDialogs()) result.signInAsked = true;

  const bars = [...document.querySelectorAll('tr[role="img"][aria-label]')].map(aria);
  const hist = [5, 4, 3, 2, 1].map((s) => {
    const b = bars.find((l) => new RegExp(`^${s} stars?,`, "i").test(l));
    return b ? num(b.split(",")[1]) : null;
  });
  result.histogram = hist.every((v) => v != null) ? hist : null;
  if (!result.histogram) missing.push("star breakdown");

  // Newest first, so "new in the last 30 / 90 days" can be counted.
  const sortBtn = document.querySelector('button[aria-label="Sort reviews"], button[data-value="Sort"]');
  if (sortBtn) {
    sortBtn.click();
    const item = await waitFor(() => {
      const items = [...document.querySelectorAll('[role="menuitemradio"]')];
      return items.find((i) => i.getAttribute("data-index") === "1") || items.find((i) => /newest/i.test(i.textContent));
    }, 4000);
    if (item) {
      item.click();
      result.sortedNewest = true;
      await sleep(1800);
    } else if (dismissDialogs()) {
      result.signInAsked = true;
    }
  }

  const outerCards = () => [...document.querySelectorAll("[data-review-id]")].filter((el) => {
    const id = el.getAttribute("data-review-id");
    return !el.parentElement.closest(`[data-review-id="${CSS.escape(id)}"]`);
  });
  const scroller = (() => {
    let el = outerCards()[0];
    while (el && el !== document.body) {
      const st = getComputedStyle(el);
      if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 40) return el;
      el = el.parentElement;
    }
    return null;
  })();

  const want = Math.min(reviews, Math.max(1, maxReviews));
  const deadline = Date.now() + 150000;
  let last = 0;
  let still = 0;
  while (scroller && Date.now() < deadline) {
    const n = new Set(outerCards().map((c) => c.getAttribute("data-review-id"))).size;
    if (n >= want) break;
    if (n === last) {
      still += 1;
      if (still >= 6) break;
    } else {
      still = 0;
      last = n;
      say(`Reading reviews: ${n} of ${reviews}…`);
    }
    scroller.scrollTop = scroller.scrollHeight;
    await sleep(900 + still * 300);
    if (dismissDialogs()) {
      result.signInAsked = true;
      break;
    }
  }

  // Open "See more" so the text is whole, then read every card.
  for (const b of document.querySelectorAll('[data-review-id] button[aria-label="See more"][aria-expanded="false"]')) b.click();
  await sleep(400);

  const AGO = /^(?:Edited\s+)?(a|an|\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/i;
  const seen = new Set();
  for (const card of outerCards()) {
    const id = card.getAttribute("data-review-id");
    if (seen.has(id)) continue;
    seen.add(id);
    const leaves = [...card.querySelectorAll("span, div")].filter((e) => e.childElementCount === 0);
    const ownerHead = leaves.find((e) => /^Response from the owner$/i.test(clean(e.textContent)));
    const ownerBlock = ownerHead ? (ownerHead.parentElement && ownerHead.parentElement.parentElement) || ownerHead.parentElement : null;
    const own = (e) => !ownerBlock || !ownerBlock.contains(e);
    const starEl = [...card.querySelectorAll('[role="img"][aria-label]')].find((e) => /star/i.test(aria(e)) && own(e));
    const agoEl = leaves.find((e) => own(e) && AGO.test(clean(e.textContent)));
    const textEl = [...card.querySelectorAll(".wiI7pd")].find(own)
      || leaves.filter((e) => own(e) && e.tagName === "SPAN").sort((a, b) => b.textContent.length - a.textContent.length)[0];
    let ownerText = "";
    if (ownerBlock) {
      // "Response from the owner" and its age ("4 months ago") sit above the reply text.
      ownerText = clean(ownerBlock.innerText.replace(/Response from the owner/i, ""))
        .replace(/^(?:Edited\s+)?(?:a|an|\d+)\s+(?:second|minute|hour|day|week|month|year)s?\s+ago\s*/i, "");
    }
    result.list.push({
      id,
      author: clean(aria(card)).slice(0, 120),
      stars: starEl ? num(aria(starEl)) : null,
      ago: agoEl ? clean(agoEl.textContent).replace(/^Edited\s+/i, "") : "",
      text: clean(textEl ? textEl.textContent : "").replace(/\s*More$/, "").slice(0, 5000),
      replied: !!ownerHead,
      reply: ownerText.slice(0, 4100),
    });
  }
  if (!result.signedOut) result.signedOut = isSignedOut();
  say(`Read ${result.list.length} of ${reviews} reviews.`);
  return { ok: true, place, reviews: result, missing };
}
