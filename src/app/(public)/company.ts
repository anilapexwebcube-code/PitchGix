export const ADDRESS = "30 N Gould St, STE R, Sheridan, WY 82801, USA";

// The contact details shown on /contact, as published on https://apexwebcube.com/contact-us/
export const CONTACT = {
  email: "info@apexwebcube.com",
  phone: { label: "+91 88247 98154", href: "tel:+918824798154" },
  whatsapp: "https://wa.me/918824798154",
  offices: [
    { name: "Head office", place: "Jaipur, India", address: "8/313, D-Block, Sector 8, Malviya Nagar, Jaipur, Rajasthan 302017" },
    { name: "Branch office", place: "Jaipur, India", address: "The Pavilion, B144, Rana Sanga Marg, Mahal Yojana, Mahal Scheme, Pratap Nagar, Jaipur, Rajasthan 302017" },
    { name: "US office", place: "Sheridan, Wyoming", address: ADDRESS },
  ],
  social: [
    { label: "Facebook", href: "https://www.facebook.com/people/Apexwebcube/100077752446405/" },
    { label: "Instagram", href: "https://www.instagram.com/apexwebcube/" },
    { label: "X", href: "https://x.com/ApexWebCube" },
    { label: "Pinterest", href: "https://www.pinterest.com/awebcube/" },
  ],
} as const;
