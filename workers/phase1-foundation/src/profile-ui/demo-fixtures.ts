import type {
  BusinessProfileViewModel,
  LiveOffers,
} from "./profile-view-model";
import { siteDataFixture } from "./site/site-data-fixture";

const asset = (name: string, alt: string) => ({ src: name, alt });
const navigation = {
  homeHref: "/local/preview/demo",
  catalogHref: "/local/preview/catalog",
  cartHref: "/local/preview/cart/onsite",
};

export const northsideProfile: BusinessProfileViewModel = {
  catalogSearchLabel: "Search coffee, pastries, and more",
  orderCharges: { delivery: { taxPercent: 14, deliveryFeeMinor: 114 }, onsite: { taxPercent: 14, serviceFeeMinor: 114 }, pickup: { taxPercent: 14 } },
  language: "en",
  direction: "ltr",
  brandName: "Northside Coffee",
  businessName: "Northside Coffee",
  logo: { src: "/profile-assets/site/assets/logo.svg", alt: "Northside Coffee logo" },
  cover: { src: "/profile-assets/site/assets/cover.avif", alt: "", src2x: "/profile-assets/site/assets/cover-2x.avif" },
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
      image: { src: "/profile-assets/site/assets/coffee.avif", alt: "", src2x: "/profile-assets/site/assets/coffee-2x.avif" },
    },
    {
      id: "bring-the-bar",
      title: "Bring the bar",
      description: "Coffee and pastry service for your next gathering.",
      points: ["Barista and espresso bar", "Pastries from our bakery", "Set up for up to 50 guests"],
      price: "2500.00 EGP",
      image: { src: "/profile-assets/site/assets/catering.avif", alt: "", src2x: "/profile-assets/site/assets/catering-2x.avif" },
    },
    {
      id: "make-it-a-moment",
      title: "Make it a moment",
      description: "Book our sunny back room for a small event.",
      points: ["Seats up to 20 guests", "Coffee and pastry package", "Booked in advance"],
      price: "1200.00 EGP",
      image: { src: "/profile-assets/site/assets/events.avif", alt: "", src2x: "/profile-assets/site/assets/events-2x.avif" },
    },
  ],
  topPicks: [
    {
      id: "flat-white",
      name: "Northside\nFlat White",
      description: "Double espresso, silky oat milk",
      price: "5.50 EGP",
      image: { src: "/profile-assets/site/assets/flat-white.avif", alt: "Northside Flat White" },
      featured: true,
    },
    {
      id: "morning-bun",
      name: "Cardamom\nMorning Bun",
      description: "Laminated in-house, every morning",
      price: "4.25 EGP",
      image: { src: "/profile-assets/site/assets/cover.avif", alt: "Cardamom Morning Bun" },
      featured: true,
    },
    {
      id: "pour-over",
      name: "Single-Origin\nPour-over",
      description: "Rotating beans, brewed to order",
      price: "6.00 EGP",
      image: { src: "/profile-assets/site/assets/pour-over.avif", alt: "Single-Origin Pour-over" },
      featured: true,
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
  gallery: [
    { src: "/profile-assets/site/assets/the-bar.avif", alt: "The Bar" },
    { src: "/profile-assets/site/assets/the-bar.avif", alt: "The Bar" },
    { src: "/profile-assets/site/assets/the-bar.avif", alt: "The Bar" },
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
    { name: "Queen Street West", address: "1148 Queen St W", directionsHref: "https://maps.google.com/?q=1148+Queen+Street+West+Toronto", image: { src: "/profile-assets/site/assets/coffee.avif", src2x: "/profile-assets/site/assets/coffee-2x.avif", alt: "" } },
    { name: "Kensington Market", address: "31 Baldwin Street", directionsHref: "https://maps.google.com/?q=31+Baldwin+Street+Toronto", image: { src: "/profile-assets/site/assets/catering.avif", alt: "" } },
    { name: "The Junction", address: "2705 Dundas St W", directionsHref: "https://maps.google.com/?q=2705+Dundas+Street+West+Toronto", image: { src: "/profile-assets/site/assets/events.avif", alt: "" } },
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

export const northsideDemoProfile: BusinessProfileViewModel = {
  ...northsideProfile,
  // The six live bundle offers of final-next's Top picks; the same data the catalog reads from site-data-fixture.
  liveOffers: siteDataFixture.liveOffers as unknown as LiveOffers,
  vodafoneCash: { number: "01004060919" },
  wifi: { slug: "northside-coffee", skipEnabled: true, ssid: "Northside-Guest", password: "northside-guest-2026", fields: [{ name: "name", type: "text", required: true, label: "Name" }, { name: "phone", type: "phone", required: true, label: "Phone number" }, { name: "instagram", type: "text", required: false, label: "Instagram link (optional)" }] },
};
