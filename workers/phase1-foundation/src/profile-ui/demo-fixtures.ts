import type {
  BusinessProfileViewModel,
  CatalogViewModel,
  CartViewModel,
  ProfileBranch,
  ProfileProduct,
  CartLine,
} from "./profile-renderer";

const asset = (name: string, alt: string) => ({ src: name, alt });
const navigation = {
  homeHref: "/local/preview/demo",
  catalogHref: "/local/preview/catalog",
  cartHref: "/local/preview/cart/onsite",
};

export const northsideProfile: BusinessProfileViewModel = {
  language: "en",
  direction: "ltr",
  brandName: "Northside Coffee",
  businessName: "Northside Coffee",
  logo: asset("imgNorthsideCoffeeBusinessLogo.svg", "Northside Coffee emblem"),
  cover: asset("imgProfileCoverPhotograph.webp", "Coffee bar at Northside Coffee"),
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
      id: "coffee",
      title: "The Bar",
      description: "A thoughtful cup, made fresh at the bar.",
      detail: "Watch our baristas prepare a thoughtful cup with carefully sourced beans and freshly steamed milk.",
      actionLabel: "Ask us on WhatsApp",
      image: asset("img01Coffee.webp", "Barista preparing coffee at the bar"),
    },
    {
      id: "catering",
      title: "Fresh daily",
      description: "Small-batch pastries, baked in-house each morning.",
      detail: "Our pastry case changes with the season, with fresh bakes made in-house every day.",
      actionLabel: "Ask us on WhatsApp",
      image: asset("img02Catering.webp", "Coffee and pastries served at the café"),
    },
    {
      id: "events",
      title: "A seat by the window",
      description: "Settle in and enjoy a slower moment in the neighborhood.",
      detail: "Find a comfortable seat, order something you love, and make yourself at home.",
      image: asset("img03Events.webp", "Guests gathering in the café"),
    },
  ],
  topPicks: [
    {
      id: "flat-white",
      name: "Northside Flat White",
      description: "Double espresso, silky oat milk",
      price: "5.50 £",
      image: asset("imgNorthsideFlatWhite.webp", "Northside flat white"),
      featured: true,
    },
    {
      id: "pour-over",
      name: "Single-Origin Pour-over",
      description: "Rotating beans, brewed to order",
      price: "£6.00",
      image: asset("imgSingleOriginPourOver.webp", "Single-origin pour-over"),
      featured: true,
    },
  ],
  testimonials: [
    { quote: "The best flat white on the west side. And the cardamom bun is dangerous.", author: "MAYA R.", rating: "5.0" },
    { quote: "A lovely place to start the day. The team remembers your order.", author: "JAMES T.", rating: "5.0" },
  ],
  about: {
    heading: "A good cup, made with care",
    body: "Northside is a neighbourhood cafe and bakery on Queen Street West. We serve coffee from local roasters and bake pastries in-house.",
  },
  gallery: [
    asset("923-1951_imgTheBarGraphic.webp", "The bar, illustrated"),
    asset("923-1951_imgFreshDailyGraphic.webp", "Fresh daily, illustrated"),
    asset("923-1951_imgASeatByTheWindowGraphic.webp", "A seat by the window, illustrated"),
  ],
  socialLinks: [
    { label: "INSTAGRAM", href: "https://instagram.com/", icon: "imgInstagramIcon.svg" },
    { label: "TIKTOK", href: "https://tiktok.com/", icon: "imgTiktokIcon.svg" },
    { label: "FACEBOOK", href: "https://facebook.com/", icon: "imgFacebookIcon.svg" },
  ],
  openingHours: [
    { day: "MON — FRI", hours: "7:00 AM — 6:00 PM" },
    { day: "SATURDAY", hours: "8:00 AM — 5:00 PM" },
    { day: "SUNDAY", hours: "8:00 AM — 4:00 PM" },
  ],
  branches: [
    { name: "Queen Street West", address: "1148 Queen St W", hours: "Open today · until 5:00 PM", directionsHref: "https://maps.google.com/?q=1148+Queen+Street+West+Toronto", image: asset("img01Coffee.webp", "Northside coffee bar") },
    { name: "King Street", address: "31 King Street West", hours: "Open today · until 4:00 PM", directionsHref: "https://maps.google.com/?q=31+King+Street+West+Toronto", image: asset("img03Events.webp", "Northside café gathering") },
  ],
  faqs: [
    { question: "Do you have plant-based milk?", answer: "Yes. Oat and almond milk are always available." },
    { question: "Can I book a table?", answer: "Walk-ins are welcome. Call us for groups of six or more." },
    { question: "Are dogs welcome?", answer: "Friendly dogs are welcome on the patio." },
  ],
  payments: [asset("imgArcticonsInstapay.svg", "InstaPay"), asset("imgSimpleIconsVodafone.svg", "Vodafone Cash")],
  footerLogo: asset("imgNexTapLogoGoldLockup.svg", "NexTap"),
  navigation,
};

const primaryBranch: ProfileBranch = {
  name: "Queen Street West",
  address: "1148 Queen Street West, Toronto",
  hours: "Open today · until 5:00 PM",
  directionsHref: "https://maps.google.com/?q=1148+Queen+Street+West+Toronto",
};

export const northsideCatalog: CatalogViewModel = {
  language: "en",
  direction: "ltr",
  brandName: "Northside Coffee",
  heading: "Find your next favorite.",
  searchLabel: "Search coffee, pastries, and more",
  filterLabel: "Filter by category",
  categories: [
    { name: "Coffee", image: asset("imgCategoryCoffeeImage.webp", "Coffee") },
    { name: "Cold drinks", image: asset("imgCategoryColdDrinksImage.webp", "Cold drinks") },
    { name: "Pastries", image: asset("imgCategoryBreakfastImage.webp", "Pastries") },
    { name: "Breakfast", image: asset("imgCategoryBreakfastImage.webp", "Breakfast") },
    { name: "Beans", image: asset("imgCategoryCoffeeImage.webp", "Coffee beans") },
  ],
  offers: [
    {
      title: "A little extra",
      price: "£20",
      description: "Add a pastry to any latte, save £2",
      image: asset("imgALittleExtraOfferImage.webp", "Latte and pastry offer"),
      actionLabel: "Add to order",
      badge: "LIMITED OFFER",
    },
    {
      title: "A better morning",
      price: "£8",
      description: "Your favorite coffee and a fresh pastry",
      image: asset("imgABetterMorningOfferImage.webp", "Coffee and breakfast offer"),
      actionLabel: "Add to order",
      badge: "MORNING FAVORITE",
    },
  ],
  products: [
    { id: "menu-coffee", name: "Coffee", description: "Espresso, batch brew and rotating single origins.", price: "£4.50", image: asset("imgCategoryCoffeeImage.webp", "Coffee"), category: "Coffee" },
    { id: "menu-cold", name: "Cold drinks", description: "Iced coffee, teas and house coolers.", price: "£4.75", image: asset("imgCategoryColdDrinksImage.webp", "Cold drinks"), category: "Cold drinks" },
    { id: "house-cappuccino", name: "House Cappuccino", description: "Double espresso, silky milk", price: "£4.75", image: asset("imgCategoryCoffeeImage.webp", "House cappuccino"), category: "Coffee", customizable: true, options: [{ name: "Milk", values: ["Whole milk", "Oat milk", "Almond milk"] }, { name: "Size", values: ["Regular", "Large"] }] },
    { id: "honey-oat-latte", name: "Honey Oat Latte", description: "Double espresso, oat milk, and wildflower honey. Smooth, softly sweet, and served hot or iced.", price: "£5.25", image: asset("imgALittleExtraOfferImage.webp", "Honey oat latte"), category: "Coffee", customizable: true, options: [{ name: "Milk", values: ["Oat milk", "Dairy", "Almond"] }, { name: "Temperature", values: ["Hot", "Iced"] }] },
    { id: "iced-caramel-latte", name: "Iced Caramel Latte", description: "Cold espresso with house caramel", price: "£5.50", image: asset("imgCategoryColdDrinksImage.webp", "Iced caramel latte"), category: "Cold drinks", customizable: true, options: [{ name: "Milk", values: ["Whole milk", "Oat milk"] }] },
    { id: "pistachio-cloud", name: "Pistachio Cloud", description: "Espresso, pistachio cream, soft foam", price: "£6.00", image: asset("imgCategoryBreakfastImage.webp", "Pistachio cloud drink"), category: "Cold drinks" },
    { id: "butter-croissant", name: "Butter Croissant", description: "Laminated in-house each morning", price: "£3.25", image: asset("imgABetterMorningOfferImage.webp", "Butter croissant"), category: "Pastries" },
    { id: "market-focaccia", name: "Market Focaccia", description: "Seasonal vegetables, house herbs", price: "£7.50", image: asset("imgALittleExtraOfferImage.webp", "Market focaccia"), category: "Breakfast" },
  ],
  footerLogo: asset("imgNexTapLogoGoldLockup.svg", "NexTap"),
  cartHref: "/local/preview/cart/onsite",
  navigation,
};

const cartProduct = (product: ProfileProduct, quantity: number, selectedOptions: string[] = []): CartLine => ({ product, quantity, selectedOptions });

export const onsiteCart: CartViewModel = {
  language: "en", direction: "ltr", brandName: "Northside Coffee", mode: "onsite",
  navigation,
  lines: [
    cartProduct({ ...northsideCatalog.products[1]!, name: "Honey oat latte", price: "£5.80", description: "Oat milk · wildflower honey" }, 1, ["Oat milk", "wildflower honey"]),
    cartProduct({ ...northsideCatalog.products[4]!, name: "Butter croissant", price: "£3.60", description: "Baked in small batches" }, 1),
  ],
  subtotal: "£15.20", total: "£17.33", noteLabel: "Add a note for your order...", disclaimer: "14% service fees included", paymentDetailsNote: "PAYMENT DETAILS ARE PROVIDED BY THE BUSINESS. NexTap does not process payments.", footerLogo: northsideCatalog.footerLogo,
};

export const deliveryCart: CartViewModel = {
  ...onsiteCart, mode: "delivery", fees: "£3.00", subtotal: "£15.20", total: "£18.20",
  branch: { ...primaryBranch, address: "12 Main St, Cairo" },
};

export const pickupCart: CartViewModel = {
  ...onsiteCart, mode: "pickup", subtotal: "£15.20", total: "£15.20", branch: { ...primaryBranch, hours: "Sat, 22 Nov · 4:00 PM" }, customerName: "Abdelrahman",
};
