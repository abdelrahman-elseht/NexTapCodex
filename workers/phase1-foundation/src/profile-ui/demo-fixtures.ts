import type {
  BusinessProfileViewModel,
  LiveOffers,
} from "./profile-view-model";
import { defaultProgram } from "../domain/loyalty";
import { pageLoyalty } from "../domain/loyalty-page-line";
import { demoPhotoPreviews } from "./site/demo-photo-previews";
import { siteDataFixture } from "./site/site-data-fixture";
import { demoOrderDeals } from "./demo-order-deals";

const asset = (name: string, alt: string) => ({ src: name, alt });
const navigation = {
  homeHref: "/local/preview/demo",
  catalogHref: "/local/preview/catalog",
  cartHref: "/local/preview/cart/onsite",
};

export const northsideProfile: BusinessProfileViewModel = {
  catalogSearchLabel: "Search coffee, pastries, and more",
  orderCharges: { delivery: { taxPercent: 14, deliveryFeeMinor: 114 }, onsite: { taxPercent: 14, servicePercent: 12 }, pickup: { taxPercent: 14 } },
  language: "en",
  direction: "ltr",
  brandName: "Northside Coffee",
  businessName: "Northside Coffee",
  logo: { src: "/profile-assets/site/assets/logo-photo.avif", srcLarge: "/profile-assets/site/assets/logo-photo-view.avif", alt: "Northside Coffee logo" },
  cover: { src: "/profile-assets/site/assets/morning-bun-cover.avif", alt: "" },
  location: "Queen Street West",
  openStatus: "Open now · until 5:00 PM",
  rating: "4.9",
  contact: {
    phone: "+14165550148",
    whatsapp: "https://wa.me/14165550148",
    vcard: "/profile-assets/northside-contact.vcf",
  },
  actions: {
    directions: "https://maps.google.com/?q=Queen+Street+West",
    reviews: "https://www.google.com/search?q=Northside+Coffee+reviews",
    catalogHref: "/local/preview/catalog",
  },
  update: {
    label: "TODAY'S UPDATE",
    age: "15 MIN AGO",
    message: "Fresh pastries are out at 7:30 AM.",
  },
  services: [
    {
      id: "thoughtful-brews",
      title: "Thoughtful brews",
      description: "Espresso, batch brew and rotating single origins.",
      points: ["Espresso and batch brew", "Rotating single origins", "Brewed to order"],
      price: "60.00 EGP",
      image: { src: "/profile-assets/site/assets/espresso-bar-service.avif", alt: "" },
    },
    {
      id: "bring-the-bar",
      title: "Bring the bar",
      description: "Coffee and pastry service for your next gathering.",
      points: ["Barista and espresso bar", "Pastries from our bakery", "Set up for up to 50 guests"],
      price: "2500.00 EGP",
      image: { src: "/profile-assets/site/assets/catering-service.avif", alt: "" },
    },
    {
      id: "make-it-a-moment",
      title: "Make it a moment",
      description: "Book our sunny back room for a small event.",
      points: ["Seats up to 20 guests", "Coffee and pastry package", "Booked in advance"],
      price: "1200.00 EGP",
      image: { src: "/profile-assets/site/assets/events-service.avif", alt: "" },
    },
  ],
  testimonials: [
    { quote: "The best flat white on the west side. And the cardamom bun is dangerous.", author: "MAYA R.", rating: "5.0", note: "Regular since 2022" },
    { quote: "A lovely place to start the day. The team remembers your order.", author: "JAMES T.", rating: "5.0", note: "Neighbourhood regular" },
    { quote: "Warm, calm, and always a very good cup.", author: "LENA K.", rating: "5.0", note: "Visited last week" },
  ],
  about: {
    heading: "About Northside",
    body: "Northside is a neighbourhood cafe and bakery on Queen Street West.\n\nWe serve coffee from local roasters and bake pastries in-house.",
  },
  // Three main photos with their extra photos (the photo window shows them two to a row); the first has 8 extras, so its
  // window scrolls (owner, Dec 11). 12 different photos in all.
  gallery: [
    { src: "/profile-assets/site/assets/the-bar-gallery.avif", alt: "The Bar", extras: [
      { src: "/profile-assets/site/assets/espresso-bar-gallery.avif", alt: "Coffee at the bar" }, { src: "/profile-assets/site/assets/pour-over-gallery.avif", alt: "Pour over" },
      { src: "/profile-assets/site/assets/flat-white-gallery.avif", alt: "Flat white" }, { src: "/profile-assets/site/assets/events-gallery.avif", alt: "An evening at Northside" },
      { src: "/profile-assets/site/assets/focaccia-gallery.avif", alt: "Breakfast" }, { src: "/profile-assets/site/assets/latte-art-gallery.avif", alt: "Our coffee" },
      { src: "/profile-assets/site/assets/pistachio-cloud-gallery.avif", alt: "Cold drinks" }, { src: "/profile-assets/site/assets/croissant-gallery.avif", alt: "Weekend offer" },
    ] },
    { src: "/profile-assets/site/assets/morning-bun-gallery.avif", alt: "Queen Street West", extras: [
      { src: "/profile-assets/site/assets/catering-gallery.avif", alt: "Catering" }, { src: "/profile-assets/site/assets/the-bar-gallery.avif", alt: "The Bar" },
    ] },
    { src: "/profile-assets/site/assets/events-gallery.avif", alt: "Events", extras: [
      { src: "/profile-assets/site/assets/flat-white-gallery.avif", alt: "Flat white" }, { src: "/profile-assets/site/assets/pour-over-gallery.avif", alt: "Pour over" },
      { src: "/profile-assets/site/assets/iced-caramel-gallery.avif", alt: "Seasonal offer" }, { src: "/profile-assets/site/assets/catering-gallery.avif", alt: "Catering" },
    ] },
  ],
  socialLinks: [
    { label: "Instagram", href: "https://www.instagram.com/northside/", icon: "/profile-assets/site/assets/icon-instagram.svg", handle: "@northside" },
    { label: "TikTok", href: "https://www.tiktok.com/@northsidecoffee", icon: "/profile-assets/site/assets/icon-tiktok.svg", handle: "@northsidecoffee" },
    { label: "Facebook", href: "https://www.facebook.com/northsidecoffee", icon: "/profile-assets/site/assets/icon-facebook.svg", handle: "Northside Coffee" },
  ],
  openingWeek: {
    timezone: "America/Toronto",
    intervals: [
      { weekday: 0, startMinute: 480, endMinute: 960, allDay: false },
      { weekday: 1, startMinute: 420, endMinute: 1080, allDay: false },
      { weekday: 2, startMinute: 420, endMinute: 1080, allDay: false },
      { weekday: 3, startMinute: 420, endMinute: 1080, allDay: false },
      { weekday: 4, startMinute: 420, endMinute: 1080, allDay: false },
      { weekday: 5, startMinute: 420, endMinute: 1080, allDay: false },
      { weekday: 6, startMinute: 480, endMinute: 1020, allDay: false },
    ],
  },
  openingHours: [
    { day: "MON — FRI", hours: "7:00 AM — 6:00 PM" },
    { day: "SATURDAY", hours: "8:00 AM — 5:00 PM" },
    { day: "SUNDAY", hours: "8:00 AM — 4:00 PM" },
  ],
  branches: [
    { name: "Queen Street West", address: "1148 Queen St W", directionsHref: "https://maps.google.com/?q=1148+Queen+Street+West+Toronto", image: { src: "/profile-assets/site/assets/espresso-bar-service.avif", alt: "" } },
    { name: "Kensington Market", address: "31 Baldwin Street", directionsHref: "https://maps.google.com/?q=31+Baldwin+Street+Toronto", tapTo: "link", linkHref: "https://www.instagram.com/northside/", image: { src: "/profile-assets/site/assets/catering-service.avif", alt: "" } },
    { name: "The Junction", address: "2705 Dundas St W", directionsHref: "https://maps.google.com/?q=2705+Dundas+Street+West+Toronto", image: { src: "/profile-assets/site/assets/events-service.avif", alt: "" } },
  ],
  faqs: [
    { question: "Do you have plant-based milk?", answer: "Yes. Oat and almond milk are always available." },
    { question: "Can I book a table?", answer: "Walk-ins are welcome. Call us for groups of six or more." },
    { question: "Are dogs welcome?", answer: "Friendly dogs are welcome on the patio." },
    { question: "Are you open on Sundays?", answer: "Yes. Sundays from 8:00 AM to 4:00 PM." },
    { question: "How can I pay?", answer: "We accept InstaPay and Vodafone Cash." },
  ],
  payments: [{ src: "/profile-assets/site/assets/icon-instapay.svg", alt: "InstaPay" }, { src: "/profile-assets/site/assets/icon-vodafone.svg", alt: "Vodafone Cash" }],
  footerLogo: asset("/profile-assets/site/assets/logo.svg", "NexTap"),
  navigation,
};

// The demo photos carry the blurred previews the owner's browser would have made at upload (generated, scripts/build-demo-photo-previews.mjs).
const withPreview = <T extends { src: string }>(image: T): T & { preview?: string } => {
  const preview = demoPhotoPreviews[image.src.replace(/^.*\//, "").replace(/\.avif$/, "")];
  return preview ? { ...image, preview } : image;
};

export const northsideDemoProfile: BusinessProfileViewModel = {
  ...northsideProfile,
  services: northsideProfile.services.map((service) => ({ ...service, image: withPreview(service.image) })),
  gallery: northsideProfile.gallery.map((card) => ({ ...withPreview(card), ...(card.extras ? { extras: card.extras.map(withPreview) } : {}) })),
  // Loyalty on, as a business with stamps: the checkout shows the optional WhatsApp number and the program line under it.
  loyalty: pageLoyalty({ ...defaultProgram, enabled: true, rewardEn: "A free coffee", rewardAr: "قهوة مجانية" }),
  // The six live bundle offers of final-next's Top picks; the same data the catalog reads from site-data-fixture.
  liveOffers: siteDataFixture.liveOffers as unknown as LiveOffers,
  // The 15 sample checkout offers (demo-order-deals.ts), one of each shape the owner's offer builder makes.
  orderDeals: demoOrderDeals("en"),
  vodafoneCash: { number: "01004060919" },
  wifi: { slug: "northside-coffee", skipEnabled: true, ssid: "Northside-Guest", password: "northside-guest-2026", fields: [{ name: "name", type: "text", required: true, label: "Name" }, { name: "phone", type: "phone", required: true, label: "Phone number" }, { name: "instagram", type: "text", required: false, label: "Instagram link (optional)" }] },
};
