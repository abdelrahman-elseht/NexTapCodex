// Templates 1 to 8 of the guest site template catalog, in catalog order (classic to checker): data only, moved
// unchanged out of site-templates.ts, which owns the type, the full ordered list and the lookup.
import type { SiteTemplate } from "./site-templates";
export const siteTemplatesPart1: SiteTemplate[] = [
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
  }
];
