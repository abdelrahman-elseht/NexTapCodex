// Owns the guest site's 16 owner-approved visual templates and their copied font metadata.
// Converted from docs/mockups/guest-templates/data/templates-v2.json; rendering lives in profile-ui/site/site-template.ts.
export type SiteTemplateGroup = "calm" | "bold" | "street" | "bright";
export interface SiteTemplate { id:string; group:SiteTemplateGroup; nameEn:string; nameAr:string; colors:{main:string;onMain:string;page:string;accent:string;ink:string;muted:string}; tokens:Record<string,string>; touches:Record<string,string|number>; latin:{file:string;sizeAdjust:number;ascent?:number;descent?:number}|null; arabic:{file:string;sizeAdjust:number}|null; contrast:Record<string,number>; }
export const siteTemplates: SiteTemplate[] = [
  {
    "id": "classic",
    "group": "calm",
    "nameEn": "NexTap classic",
    "nameAr": "كلاسيكي",
    "colors": {
      "main": "#490f24",
      "onMain": "#f8f4ec",
      "page": "#e7dac3",
      "accent": "#d7ad58",
      "ink": "#211b1c",
      "muted": "#6b635c"
    },
    "tokens": {
      "--secondary": "#e7dac3",
      "--white": "#f8f4ec",
      "--announcement": "#681533",
      "--black": "#211b1c",
      "--small-txt": "#6b635c",
      "--surface-soft": "#f0e7d8",
      "--line": "#5c544e",
      "--badge-ink": "#f8f4ec",
      "--badge-ring": "#f8f4ec",
      "--on-dark-muted": "rgb(248 244 236 / 0.7)",
      "--shadow-card": "0 2px 2.5px #c9bdaa",
      "--ink": "#211b1c"
    },
    "touches": {},
    "latin": null,
    "arabic": null,
    "contrast": {
      "Text on main colour": 13.9,
      "Icons/labels on tiles": 13.9,
      "Headings on page": 11.05,
      "Accent with main": 7.27,
      "Body text on page": 12.29,
      "Small grey text on page": 4.27,
      "Small grey on tiles": 5.37,
      "Text on announcement band": 10.74,
      "Main on soft panels": 13.45
    }
  },
  {
    "id": "espresso",
    "group": "calm",
    "nameEn": "Espresso",
    "nameAr": "إسبريسو",
    "colors": {
      "main": "#2e1a10",
      "onMain": "#f7f2ea",
      "page": "#ead9c4",
      "accent": "#c8915a",
      "ink": "#2b1a12",
      "muted": "#6e5a4c"
    },
    "tokens": {
      "--secondary": "#ead9c4",
      "--white": "#f7f2ea",
      "--announcement": "#412517",
      "--black": "#2b1a12",
      "--small-txt": "#6e5a4c",
      "--surface-soft": "#f0e6d7",
      "--line": "#645347",
      "--badge-ink": "#f7f2ea",
      "--badge-ring": "#f7f2ea",
      "--on-dark-muted": "rgb(247 242 234 / 0.7)",
      "--shadow-card": "0 2px 2.5px #cdbca9",
      "--radius-button": "999px",
      "--ink": "#2b1a12"
    },
    "touches": {
      "radiusButton": 999
    },
    "latin": {
      "file": "espresso-latin.02f30f94fdb13a60.woff2",
      "sizeAdjust": 1.03,
      "ascent": 102,
      "descent": 34
    },
    "arabic": {
      "file": "espresso-arabic.089d1a6eca3831cf.woff2",
      "sizeAdjust": 1.012
    },
    "contrast": {
      "Text on main colour": 14.82,
      "Icons/labels on tiles": 14.82,
      "Headings on page": 11.97,
      "Accent with main": 6.02,
      "Body text on page": 12.09,
      "Small grey text on page": 4.71,
      "Small grey on tiles": 5.83,
      "Text on announcement band": 12.55,
      "Main on soft panels": 13.37
    }
  },
  {
    "id": "olive",
    "group": "calm",
    "nameEn": "Olive garden",
    "nameAr": "حديقة الزيتون",
    "colors": {
      "main": "#343d1f",
      "onMain": "#f4efe4",
      "page": "#e6ddca",
      "accent": "#e9a27c",
      "ink": "#22261a",
      "muted": "#5f6253"
    },
    "tokens": {
      "--secondary": "#e6ddca",
      "--white": "#f4efe4",
      "--announcement": "#4a572c",
      "--black": "#22261a",
      "--small-txt": "#5f6253",
      "--surface-soft": "#ede6d7",
      "--line": "#5d5d4f",
      "--badge-ink": "#f4efe4",
      "--badge-ring": "#f4efe4",
      "--on-dark-muted": "rgb(244 239 228 / 0.7)",
      "--shadow-card": "0 2px 2.5px #c9c2b0",
      "--radius-card": "20px",
      "--radius-inner": "16px",
      "--ink": "#22261a"
    },
    "touches": {
      "radiusCard": 20
    },
    "latin": {
      "file": "olive-latin.e8f83ca2e185059a.woff2",
      "sizeAdjust": 1.105,
      "ascent": 95.1,
      "descent": 31.7
    },
    "arabic": {
      "file": "espresso-arabic.089d1a6eca3831cf.woff2",
      "sizeAdjust": 1.012
    },
    "contrast": {
      "Text on main colour": 9.99,
      "Icons/labels on tiles": 9.99,
      "Headings on page": 8.49,
      "Accent with main": 5.41,
      "Body text on page": 11.44,
      "Small grey text on page": 4.63,
      "Small grey on tiles": 5.45,
      "Text on announcement band": 6.81,
      "Main on soft panels": 9.22
    }
  },
  {
    "id": "ember",
    "group": "bold",
    "nameEn": "Ember green",
    "nameAr": "الجمر الأخضر",
    "colors": {
      "main": "#0b3b32",
      "onMain": "#f6e7b8",
      "page": "#ecdcaa",
      "accent": "#ffd966",
      "ink": "#0b2a24",
      "muted": "#4f5a45"
    },
    "tokens": {
      "--secondary": "#ecdcaa",
      "--white": "#f6e7b8",
      "--announcement": "#105447",
      "--black": "#0b2a24",
      "--small-txt": "#4f5a45",
      "--surface-soft": "#f1e2b1",
      "--line": "#4e5f4c",
      "--badge-ink": "#f6e7b8",
      "--badge-ring": "#f6e7b8",
      "--on-dark-muted": "rgb(246 231 184 / 0.7)",
      "--shadow-card": "0 2px 2.5px #cac196",
      "--ink": "#0b2a24"
    },
    "touches": {
      "strip": "stripes"
    },
    "latin": {
      "file": "ember-latin.af647983d292efa0.woff2",
      "sizeAdjust": 0.937,
      "ascent": 112.1,
      "descent": 37.4
    },
    "arabic": {
      "file": "ember-arabic.2746527299f03d42.woff2",
      "sizeAdjust": 0.75
    },
    "contrast": {
      "Text on main colour": 10.11,
      "Icons/labels on tiles": 10.11,
      "Headings on page": 9.13,
      "Accent with main": 9.12,
      "Body text on page": 11.22,
      "Small grey text on page": 5.34,
      "Small grey on tiles": 5.92,
      "Text on announcement band": 7.16,
      "Main on soft panels": 9.64
    }
  },
  {
    "id": "bakesale",
    "group": "bold",
    "nameEn": "Bake sale",
    "nameAr": "مخبوزات",
    "colors": {
      "main": "#aa1f2e",
      "onMain": "#fff8ec",
      "page": "#fbe0dc",
      "accent": "#f7c948",
      "ink": "#3a0d14",
      "muted": "#6b4a45"
    },
    "tokens": {
      "--secondary": "#fbe0dc",
      "--white": "#fff8ec",
      "--announcement": "#9e1e2b",
      "--black": "#3a0d14",
      "--small-txt": "#6b4a45",
      "--surface-soft": "#fdece4",
      "--line": "#744c50",
      "--badge-ink": "#fff8ec",
      "--badge-ring": "#fff8ec",
      "--on-dark-muted": "rgb(255 248 236 / 0.7)",
      "--shadow-card": "0 2px 2.5px #dec0be",
      "--ink": "#3a0d14"
    },
    "touches": {
      "strip": "stripes",
      "caps": 1
    },
    "latin": {
      "file": "bakesale-latin.62c8eb982c325a75.woff2",
      "sizeAdjust": 0.767,
      "ascent": 136.9,
      "descent": 45.6
    },
    "arabic": {
      "file": "bakesale-arabic.c1693fa7c644df2b.woff2",
      "sizeAdjust": 1.032
    },
    "contrast": {
      "Text on main colour": 6.75,
      "Icons/labels on tiles": 6.75,
      "Headings on page": 5.7,
      "Accent with main": 4.55,
      "Body text on page": 13.46,
      "Small grey text on page": 6.24,
      "Small grey on tiles": 7.39,
      "Text on announcement band": 7.44,
      "Main on soft panels": 6.21
    }
  },
  {
    "id": "records",
    "group": "street",
    "nameEn": "Record shop",
    "nameAr": "متجر التسجيلات",
    "colors": {
      "main": "#3f2b26",
      "onMain": "#f6efe0",
      "page": "#e9dfc6",
      "accent": "#f2c230",
      "ink": "#2a1f1b",
      "muted": "#5e5248"
    },
    "tokens": {
      "--secondary": "#e9dfc6",
      "--white": "#f6efe0",
      "--announcement": "#593d36",
      "--black": "#2a1f1b",
      "--small-txt": "#5e5248",
      "--surface-soft": "#f0e7d3",
      "--line": "#63594e",
      "--badge-ink": "#f6efe0",
      "--badge-ring": "#f6efe0",
      "--on-dark-muted": "rgb(246 239 224 / 0.7)",
      "--shadow-card": "0 2px 2.5px #ccc2ac",
      "--radius-card": "2px",
      "--radius-inner": "0px",
      "--radius-button": "2px",
      "--radius-tile": "2px",
      "--radius-sheet": "8px",
      "--ink": "#2a1f1b"
    },
    "touches": {
      "radiusCard": 2,
      "radiusButton": 2,
      "radiusTile": 2,
      "strip": "rule",
      "caps": 1
    },
    "latin": {
      "file": "records-latin.1a3261b8132bc52a.woff2",
      "sizeAdjust": 0.814,
      "ascent": 129.1,
      "descent": 43
    },
    "arabic": {
      "file": "records-arabic.59932d2f7c185196.woff2",
      "sizeAdjust": 0.986
    },
    "contrast": {
      "Text on main colour": 11.57,
      "Icons/labels on tiles": 11.57,
      "Headings on page": 9.99,
      "Accent with main": 7.91,
      "Body text on page": 12.09,
      "Small grey text on page": 5.7,
      "Small grey on tiles": 6.61,
      "Text on announcement band": 8.55,
      "Main on soft panels": 10.77
    }
  },
  {
    "id": "doughy",
    "group": "bold",
    "nameEn": "Peach dough",
    "nameAr": "عجين الخوخ",
    "colors": {
      "main": "#4a0a14",
      "onMain": "#ffe9d6",
      "page": "#ffd5b8",
      "accent": "#ff7a2f",
      "ink": "#4a0a14",
      "muted": "#6e3a3a"
    },
    "tokens": {
      "--secondary": "#ffd5b8",
      "--white": "#ffe9d6",
      "--announcement": "#690e1c",
      "--black": "#4a0a14",
      "--small-txt": "#6e3a3a",
      "--surface-soft": "#ffdfc7",
      "--line": "#804745",
      "--badge-ink": "#ffe9d6",
      "--badge-ring": "#ffe9d6",
      "--on-dark-muted": "rgb(255 233 214 / 0.7)",
      "--shadow-card": "0 2px 2.5px #e4b79f",
      "--radius-card": "20px",
      "--radius-inner": "16px",
      "--ink": "#4a0a14"
    },
    "touches": {
      "radiusCard": 20
    },
    "latin": {
      "file": "doughy-latin.54e51aa107533ef1.woff2",
      "sizeAdjust": 0.817,
      "ascent": 128.5,
      "descent": 42.8
    },
    "arabic": {
      "file": "ember-arabic.2746527299f03d42.woff2",
      "sizeAdjust": 0.75
    },
    "contrast": {
      "Text on main colour": 13.3,
      "Icons/labels on tiles": 13.3,
      "Headings on page": 11.5,
      "Accent with main": 6.01,
      "Body text on page": 11.5,
      "Small grey text on page": 6.64,
      "Small grey on tiles": 7.68,
      "Text on announcement band": 10.64,
      "Main on soft panels": 12.37
    }
  },
  {
    "id": "checker",
    "group": "bold",
    "nameEn": "Checker red",
    "nameAr": "الأحمر المربع",
    "colors": {
      "main": "#aa1914",
      "onMain": "#fff6e6",
      "page": "#ffe6c2",
      "accent": "#ffc72c",
      "ink": "#1b1b1b",
      "muted": "#5a4c40"
    },
    "tokens": {
      "--secondary": "#ffe6c2",
      "--white": "#fff6e6",
      "--announcement": "#a61813",
      "--black": "#1b1b1b",
      "--small-txt": "#5a4c40",
      "--surface-soft": "#ffeed4",
      "--line": "#5f584d",
      "--badge-ink": "#fff6e6",
      "--badge-ring": "#fff6e6",
      "--on-dark-muted": "rgb(255 246 230 / 0.7)",
      "--shadow-card": "0 2px 2.5px #ddc8a9",
      "--ink": "#1b1b1b"
    },
    "touches": {
      "strip": "checker"
    },
    "latin": {
      "file": "checker-latin.fdf11e57bce39304.woff2",
      "sizeAdjust": 0.739,
      "ascent": 142.1,
      "descent": 47.4
    },
    "arabic": {
      "file": "bakesale-arabic.c1693fa7c644df2b.woff2",
      "sizeAdjust": 1.032
    },
    "contrast": {
      "Text on main colour": 6.85,
      "Icons/labels on tiles": 6.85,
      "Headings on page": 6.07,
      "Accent with main": 4.71,
      "Body text on page": 14.23,
      "Small grey text on page": 6.82,
      "Small grey on tiles": 7.7,
      "Text on announcement band": 7.09,
      "Main on soft panels": 6.45
    }
  },
  {
    "id": "riot",
    "group": "street",
    "nameEn": "Grill night",
    "nameAr": "ليلة الشواء",
    "colors": {
      "main": "#1e1d1b",
      "onMain": "#f3ead8",
      "page": "#e8dcc4",
      "accent": "#ffcf3a",
      "ink": "#1e1d1b",
      "muted": "#5b5246"
    },
    "tokens": {
      "--secondary": "#e8dcc4",
      "--white": "#f3ead8",
      "--announcement": "#2b2926",
      "--black": "#1e1d1b",
      "--small-txt": "#5b5246",
      "--surface-soft": "#eee3ce",
      "--line": "#5b564e",
      "--badge-ink": "#f3ead8",
      "--badge-ring": "#f3ead8",
      "--on-dark-muted": "rgb(243 234 216 / 0.7)",
      "--shadow-card": "0 2px 2.5px #cabfab",
      "--ink": "#1e1d1b"
    },
    "touches": {
      "strip": "checker",
      "caps": 1
    },
    "latin": {
      "file": "riot-latin.c61a8abcc70ce47a.woff2",
      "sizeAdjust": 0.941,
      "ascent": 111.5,
      "descent": 37.2
    },
    "arabic": {
      "file": "records-arabic.59932d2f7c185196.woff2",
      "sizeAdjust": 0.986
    },
    "contrast": {
      "Text on main colour": 14.09,
      "Icons/labels on tiles": 14.09,
      "Headings on page": 12.4,
      "Accent with main": 11.42,
      "Body text on page": 12.4,
      "Small grey text on page": 5.64,
      "Small grey on tiles": 6.41,
      "Text on announcement band": 12.14,
      "Main on soft panels": 13.25
    }
  },
  {
    "id": "crumbs",
    "group": "calm",
    "nameEn": "Amber crumbs",
    "nameAr": "فتات العنبر",
    "colors": {
      "main": "#1c0d07",
      "onMain": "#fff4dc",
      "page": "#ffe5b0",
      "accent": "#ff9f0a",
      "ink": "#1c0d07",
      "muted": "#6b5444"
    },
    "tokens": {
      "--secondary": "#ffe5b0",
      "--white": "#fff4dc",
      "--announcement": "#28120a",
      "--black": "#1c0d07",
      "--small-txt": "#6b5444",
      "--surface-soft": "#ffecc6",
      "--line": "#604e3a",
      "--badge-ink": "#fff4dc",
      "--badge-ring": "#fff4dc",
      "--on-dark-muted": "rgb(255 244 220 / 0.7)",
      "--shadow-card": "0 2px 2.5px #ddc597",
      "--ink": "#1c0d07"
    },
    "touches": {},
    "latin": {
      "file": "crumbs-latin.fe0f5c7900c30036.woff2",
      "sizeAdjust": 1.036,
      "ascent": 101.4,
      "descent": 33.8
    },
    "arabic": {
      "file": "bakesale-arabic.c1693fa7c644df2b.woff2",
      "sizeAdjust": 1.032
    },
    "contrast": {
      "Text on main colour": 17.32,
      "Icons/labels on tiles": 17.32,
      "Headings on page": 15.39,
      "Accent with main": 9.2,
      "Body text on page": 15.39,
      "Small grey text on page": 5.74,
      "Small grey on tiles": 6.46,
      "Text on announcement band": 16.28,
      "Main on soft panels": 16.28
    }
  },
  {
    "id": "night",
    "group": "street",
    "nameEn": "Night shift",
    "nameAr": "المناوبة الليلية",
    "colors": {
      "main": "#0d0d0d",
      "onMain": "#f5f5f0",
      "page": "#e8e6df",
      "accent": "#ff5a1f",
      "ink": "#0d0d0d",
      "muted": "#55534e"
    },
    "tokens": {
      "--secondary": "#e8e6df",
      "--white": "#f5f5f0",
      "--announcement": "#121212",
      "--black": "#0d0d0d",
      "--small-txt": "#55534e",
      "--surface-soft": "#eeeee8",
      "--line": "#4f4e4c",
      "--badge-ink": "#f5f5f0",
      "--badge-ring": "#f5f5f0",
      "--on-dark-muted": "rgb(245 245 240 / 0.7)",
      "--shadow-card": "0 2px 2.5px #c7c5bf",
      "--radius-card": "4px",
      "--radius-inner": "0px",
      "--radius-button": "4px",
      "--ink": "#0d0d0d"
    },
    "touches": {
      "strip": "stripes",
      "caps": 1,
      "radiusCard": 4,
      "radiusButton": 4
    },
    "latin": {
      "file": "night-latin.27c27ce983b0f863.woff2",
      "sizeAdjust": 0.824,
      "ascent": 127.5,
      "descent": 42.5
    },
    "arabic": {
      "file": "records-arabic.59932d2f7c185196.woff2",
      "sizeAdjust": 0.986
    },
    "contrast": {
      "Text on main colour": 17.77,
      "Icons/labels on tiles": 17.77,
      "Headings on page": 15.56,
      "Accent with main": 6.23,
      "Body text on page": 15.56,
      "Small grey text on page": 6.15,
      "Small grey on tiles": 7.02,
      "Text on announcement band": 17.13,
      "Main on soft panels": 16.69
    }
  },
  {
    "id": "sky",
    "group": "bright",
    "nameEn": "Sky checkers",
    "nameAr": "سماء",
    "colors": {
      "main": "#2140c4",
      "onMain": "#ffffff",
      "page": "#d9e8fb",
      "accent": "#ffd400",
      "ink": "#0d1f6e",
      "muted": "#44507f"
    },
    "tokens": {
      "--secondary": "#d9e8fb",
      "--white": "#ffffff",
      "--announcement": "#1a339d",
      "--black": "#0d1f6e",
      "--small-txt": "#44507f",
      "--surface-soft": "#ecf4fd",
      "--line": "#4a5b98",
      "--badge-ink": "#ffffff",
      "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)",
      "--shadow-card": "0 2px 2.5px #bacae6",
      "--ink": "#0d1f6e"
    },
    "touches": {
      "strip": "checker",
      "caps": 1
    },
    "latin": {
      "file": "sky-latin.99b12df6f86bde32.woff2",
      "sizeAdjust": 0.941,
      "ascent": 111.5,
      "descent": 37.2
    },
    "arabic": {
      "file": "sky-arabic.15b36513460843dc.woff2",
      "sizeAdjust": 0.976
    },
    "contrast": {
      "Text on main colour": 8.09,
      "Icons/labels on tiles": 8.09,
      "Headings on page": 6.51,
      "Accent with main": 5.65,
      "Body text on page": 11.74,
      "Small grey text on page": 6.25,
      "Small grey on tiles": 7.78,
      "Text on announcement band": 10.48,
      "Main on soft panels": 7.29
    }
  },
  {
    "id": "clay",
    "group": "calm",
    "nameEn": "Clay studio",
    "nameAr": "طين",
    "colors": {
      "main": "#1b1918",
      "onMain": "#f6f1ee",
      "page": "#ebe1da",
      "accent": "#e2551d",
      "ink": "#1b1918",
      "muted": "#5f5753"
    },
    "tokens": {
      "--secondary": "#ebe1da",
      "--white": "#f6f1ee",
      "--announcement": "#262422",
      "--black": "#1b1918",
      "--small-txt": "#5f5753",
      "--surface-soft": "#f0e9e4",
      "--line": "#595552",
      "--badge-ink": "#f6f1ee",
      "--badge-ring": "#f6f1ee",
      "--on-dark-muted": "rgb(246 241 238 / 0.7)",
      "--shadow-card": "0 2px 2.5px #ccc3bd",
      "--radius-button": "999px",
      "--ink": "#1b1918"
    },
    "touches": {
      "radiusButton": 999,
      "strip": "rule"
    },
    "latin": {
      "file": "clay-latin.39cbe1c81de00df0.woff2",
      "sizeAdjust": 0.793,
      "ascent": 132.4,
      "descent": 44.1
    },
    "arabic": {
      "file": "records-arabic.59932d2f7c185196.woff2",
      "sizeAdjust": 0.986
    },
    "contrast": {
      "Text on main colour": 15.63,
      "Icons/labels on tiles": 15.63,
      "Headings on page": 13.61,
      "Accent with main": 4.63,
      "Body text on page": 13.61,
      "Small grey text on page": 5.48,
      "Small grey on tiles": 6.3,
      "Text on announcement band": 13.8,
      "Main on soft panels": 14.58
    }
  },
  {
    "id": "neon",
    "group": "bold",
    "nameEn": "Neon ticket",
    "nameAr": "نيون",
    "colors": {
      "main": "#0b0b0b",
      "onMain": "#f2f2ee",
      "page": "#e4e4dc",
      "accent": "#d9ff3a",
      "ink": "#0b0b0b",
      "muted": "#4d4d48"
    },
    "tokens": {
      "--secondary": "#e4e4dc",
      "--white": "#f2f2ee",
      "--announcement": "#101010",
      "--black": "#0b0b0b",
      "--small-txt": "#4d4d48",
      "--surface-soft": "#ebebe5",
      "--line": "#4c4c4a",
      "--badge-ink": "#f2f2ee",
      "--badge-ring": "#f2f2ee",
      "--on-dark-muted": "rgb(242 242 238 / 0.7)",
      "--shadow-card": "0 2px 2.5px #c3c3bd",
      "--radius-card": "18px",
      "--radius-inner": "14px",
      "--ink": "#0b0b0b"
    },
    "touches": {
      "strip": "ticket",
      "radiusCard": 18
    },
    "latin": {
      "file": "neon-latin.bd7c4e848600c175.woff2",
      "sizeAdjust": 1.004,
      "ascent": 104.6,
      "descent": 34.9
    },
    "arabic": {
      "file": "neon-arabic.75945635c11208d3.woff2",
      "sizeAdjust": 1.019
    },
    "contrast": {
      "Text on main colour": 17.54,
      "Icons/labels on tiles": 17.54,
      "Headings on page": 15.4,
      "Accent with main": 17.17,
      "Body text on page": 15.4,
      "Small grey text on page": 6.65,
      "Small grey on tiles": 7.57,
      "Text on announcement band": 16.95,
      "Main on soft panels": 16.45
    }
  },
  {
    "id": "cobalt",
    "group": "bright",
    "nameEn": "Cobalt",
    "nameAr": "كوبالت",
    "colors": {
      "main": "#2448d8",
      "onMain": "#ffffff",
      "page": "#e3e9fb",
      "accent": "#c6f24a",
      "ink": "#0a0a0a",
      "muted": "#4a4a4a"
    },
    "tokens": {
      "--secondary": "#e3e9fb",
      "--white": "#ffffff",
      "--announcement": "#1d3aad",
      "--black": "#0a0a0a",
      "--small-txt": "#4a4a4a",
      "--surface-soft": "#f1f4fd",
      "--line": "#4b4d52",
      "--badge-ink": "#ffffff",
      "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)",
      "--shadow-card": "0 2px 2.5px #c2c8d7",
      "--radius-button": "999px",
      "--ink": "#0a0a0a"
    },
    "touches": {
      "radiusButton": 999
    },
    "latin": {
      "file": "cobalt-latin.9185c0da436e1015.woff2",
      "sizeAdjust": 0.907,
      "ascent": 115.7,
      "descent": 38.6
    },
    "arabic": {
      "file": "cobalt-arabic.0f90425ab830d5f0.woff2",
      "sizeAdjust": 0.957
    },
    "contrast": {
      "Text on main colour": 7.02,
      "Icons/labels on tiles": 7.02,
      "Headings on page": 5.78,
      "Accent with main": 5.41,
      "Body text on page": 16.32,
      "Small grey text on page": 7.31,
      "Small grey on tiles": 8.86,
      "Text on announcement band": 9.29,
      "Main on soft panels": 6.38
    }
  },
  {
    "id": "crimson",
    "group": "street",
    "nameEn": "Crimson tape",
    "nameAr": "قرمزي",
    "colors": {
      "main": "#c8102e",
      "onMain": "#ffffff",
      "page": "#fbf0d8",
      "accent": "#ffe28a",
      "ink": "#141414",
      "muted": "#55504a"
    },
    "tokens": {
      "--secondary": "#fbf0d8",
      "--white": "#ffffff",
      "--announcement": "#a00d25",
      "--black": "#141414",
      "--small-txt": "#55504a",
      "--surface-soft": "#fdf8ec",
      "--line": "#59564f",
      "--badge-ink": "#ffffff",
      "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)",
      "--shadow-card": "0 2px 2.5px #d8cfbb",
      "--radius-card": "0px",
      "--radius-inner": "0px",
      "--radius-button": "0px",
      "--radius-tile": "0px",
      "--radius-sheet": "8px",
      "--ink": "#141414"
    },
    "touches": {
      "radiusCard": 0,
      "radiusButton": 0,
      "radiusTile": 0,
      "strip": "tape",
      "caps": 1
    },
    "latin": {
      "file": "crimson-latin.35c3bcd34351dd2e.woff2",
      "sizeAdjust": 0.945,
      "ascent": 111.1,
      "descent": 37
    },
    "arabic": {
      "file": "cobalt-arabic.0f90425ab830d5f0.woff2",
      "sizeAdjust": 0.957
    },
    "contrast": {
      "Text on main colour": 5.88,
      "Icons/labels on tiles": 5.88,
      "Headings on page": 5.2,
      "Accent with main": 4.62,
      "Body text on page": 16.28,
      "Small grey text on page": 7.05,
      "Small grey on tiles": 7.98,
      "Text on announcement band": 8.14,
      "Main on soft panels": 5.55
    }
  }
];
const classic = siteTemplates.find((item) => item.id === "classic")!;
export function siteTemplate(id?:string|null):SiteTemplate { return siteTemplates.find((item)=>item.id===id) ?? classic; }
