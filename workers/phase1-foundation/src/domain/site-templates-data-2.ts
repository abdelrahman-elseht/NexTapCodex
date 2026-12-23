// Templates 14 to 25 of the guest site template catalog, in catalog order (neon to fiesta): data only, converted from
// docs/mockups/guest-templates/data/templates-v2.json (owner-approved tokens, touches, heading font metrics and contrast); site-templates.ts owns the type, the full ordered list and the lookup.
import type { SiteTemplate } from "./site-templates";
export const siteTemplatesPart2: SiteTemplate[] = [
  {
    "id": "neon", "group": "bold", "nameEn": "Neon ticket", "body": "rubik",
    "colors": {"main": "#0b0b0b", "onMain": "#f2f2ee", "page": "#e4e4dc", "accent": "#d9ff3a", "ink": "#0b0b0b", "muted": "#4d4d48"},
    "tokens": {
      "--primary": "#0b0b0b", "--secondary": "#e4e4dc", "--white": "#f2f2ee", "--accent": "#d9ff3a",
      "--announcement": "#101010", "--black": "#0b0b0b", "--ink-dark": "#060606", "--small-txt": "#4d4d48",
      "--surface-soft": "#ebebe5", "--line": "#4c4c4a", "--badge-ink": "#f2f2ee", "--badge-ring": "#f2f2ee",
      "--on-dark-muted": "rgb(242 242 238 / 0.7)", "--shadow-card": "0 2px 2.5px #c3c3bd", "--g-deep": "9 9 9", "--g-lift": "18 18 18",
      "--g-shade": "8 8 8", "--g-base": "5 5 5", "--g-sheen": "92 92 92", "--radius-card": "18px",
      "--radius-inner": "14px", "--ink": "#070707", "--tint-deep": "5 5 5", "--tint-panel": "7 7 7",
      "--tint-hero": "5 5 5", "--tint-shade": "5 5 5"
    },
    "touches": {"strip": "ticket", "radiusCard": 18},
    "latin": {"file": "neon-latin.e3216c0e87ba4b99.woff2", "sizeAdjust": 1.004, "ascent": 104.6, "descent": 34.9, "capRatio": 1.04},
    "arabic": {"file": "neon-arabic.75945635c11208d3.woff2", "sizeAdjust": 1.019},
    "intro": {"scale": 1, "digits": [-0.083, 0.162, 0.245]},
    "contrast": {
      "Text on main colour": 17.54, "Icons/labels on tiles": 17.54, "Headings on page": 15.4,
      "Accent with main": 17.17, "Body text on page": 15.4, "Small grey text on page": 6.65,
      "Small grey on tiles": 7.57, "Text on announcement band": 16.95, "Main on soft panels": 16.45
    }
  },
  {
    "id": "cobalt", "group": "bright", "nameEn": "Cobalt", "body": "alexandria",
    "colors": {"main": "#2448d8", "onMain": "#ffffff", "page": "#e3e9fb", "accent": "#c6f24a", "ink": "#0a0a0a", "muted": "#4a4a4a"},
    "tokens": {
      "--primary": "#2448d8", "--secondary": "#e3e9fb", "--white": "#ffffff", "--accent": "#c6f24a",
      "--announcement": "#2b58ff", "--black": "#0a0a0a", "--ink-dark": "#11246b", "--small-txt": "#4a4a4a",
      "--surface-soft": "#f1f4fd", "--line": "#4b4d52", "--badge-ink": "#ffffff", "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)", "--shadow-card": "0 2px 2.5px #c2c8d7", "--g-deep": "24 50 148", "--g-lift": "37 68 187",
      "--g-shade": "22 45 135", "--g-base": "14 29 87", "--g-sheen": "104 126 208", "--radius-button": "999px",
      "--ink": "#132673", "--tint-deep": "14 28 83", "--tint-panel": "19 38 115", "--tint-hero": "13 27 81",
      "--tint-shade": "13 27 80"
    },
    "touches": {"radiusButton": 999},
    "latin": {"file": "cobalt-latin.7748a001afadcb95.woff2", "sizeAdjust": 0.907, "ascent": 111.6, "descent": 42.8, "capRatio": 0.89},
    "arabic": {"file": "cobalt-arabic.0f90425ab830d5f0.woff2", "sizeAdjust": 0.957},
    "intro": {"scale": 0.981, "digits": [0, 0.151, 0.151]},
    "contrast": {
      "Text on main colour": 7.02, "Icons/labels on tiles": 7.02, "Headings on page": 5.78,
      "Accent with main": 5.41, "Body text on page": 16.32, "Small grey text on page": 7.31,
      "Small grey on tiles": 8.86, "Text on announcement band": 9.29, "Main on soft panels": 6.38
    }
  },
  {
    "id": "crimson", "group": "street", "nameEn": "Crimson tape", "body": "alexandria",
    "colors": {"main": "#c8102e", "onMain": "#ffffff", "page": "#fbf0d8", "accent": "#ffe28a", "ink": "#141414", "muted": "#55504a"},
    "tokens": {
      "--primary": "#c8102e", "--secondary": "#fbf0d8", "--white": "#ffffff", "--accent": "#ffe28a",
      "--announcement": "#d10e30", "--black": "#141414", "--ink-dark": "#550614", "--small-txt": "#55504a",
      "--surface-soft": "#fdf8ec", "--line": "#59564f", "--badge-ink": "#ffffff", "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)", "--shadow-card": "0 2px 2.5px #d8cfbb", "--g-deep": "118 8 27", "--g-lift": "150 17 41",
      "--g-shade": "107 7 25", "--g-base": "69 5 16", "--g-sheen": "183 91 107", "--radius-card": "0px",
      "--radius-inner": "0px", "--radius-button": "0px", "--radius-tile": "0px", "--radius-sheet": "8px",
      "--ink": "#5b0615", "--tint-deep": "66 5 15", "--tint-panel": "91 6 21", "--tint-hero": "65 4 15",
      "--tint-shade": "63 4 15"
    },
    "touches": {"radiusCard": 0, "radiusButton": 0, "radiusTile": 0, "strip": "tape", "caps": 1},
    "latin": {"file": "crimson-latin.fbe65fe9db408ea0.woff2", "sizeAdjust": 0.945, "ascent": 105.9, "descent": 42.3, "capRatio": 0.87},
    "arabic": {"file": "cobalt-arabic.0f90425ab830d5f0.woff2", "sizeAdjust": 0.957},
    "intro": {"scale": 1, "digits": [-0.102, 0.13, 0.232]},
    "contrast": {
      "Text on main colour": 5.88, "Icons/labels on tiles": 5.88, "Headings on page": 5.2,
      "Accent with main": 4.62, "Body text on page": 16.28, "Small grey text on page": 7.05,
      "Small grey on tiles": 7.98, "Text on announcement band": 8.14, "Main on soft panels": 5.55
    }
  },
  {
    "id": "garden", "group": "bold", "nameEn": "Garden party", "body": "readex",
    "colors": {"main": "#1d4a2c", "onMain": "#fff7ee", "page": "#f8d3e3", "accent": "#c8f04e", "ink": "#0a1b12", "muted": "#57424e"},
    "tokens": {
      "--primary": "#1d4a2c", "--secondary": "#f8d3e3", "--white": "#fff7ee", "--accent": "#c8f04e",
      "--announcement": "#29693e", "--black": "#0a1b12", "--ink-dark": "#112b1a", "--small-txt": "#57424e",
      "--surface-soft": "#fce5e8", "--line": "#515251", "--badge-ink": "#fff7ee", "--badge-ring": "#fff7ee",
      "--on-dark-muted": "rgb(255 247 238 / 0.7)", "--shadow-card": "0 2px 2.5px #d4b7c4", "--g-deep": "23 59 35", "--g-lift": "36 79 50",
      "--g-shade": "21 54 32", "--g-base": "14 35 21", "--g-sheen": "104 134 114", "--radius-card": "18px",
      "--radius-inner": "14px", "--ink": "#122e1b", "--tint-deep": "13 33 20", "--tint-panel": "18 46 27",
      "--tint-hero": "13 33 19", "--tint-shade": "12 32 19"
    },
    "touches": {"strip": "zigzag", "radiusCard": 18},
    "latin": {"file": "garden-latin.fd0b8f38026812d3.woff2", "sizeAdjust": 0.82, "ascent": 123.0, "descent": 47.8, "capRatio": 0.87},
    "arabic": {"file": "garden-arabic.3fa2327378e054c7.woff2", "sizeAdjust": 1.15},
    "intro": {"scale": 0.999, "digits": [0.033, 0.16, 0.127]},
    "contrast": {
      "Text on main colour": 9.57, "Icons/labels on tiles": 9.57, "Headings on page": 7.46,
      "Accent with main": 7.75, "Body text on page": 13.08, "Small grey text on page": 6.72,
      "Small grey on tiles": 8.63, "Text on announcement band": 11.12, "Main on soft panels": 8.47
    }
  },
  {
    "id": "honey", "group": "bold", "nameEn": "Honey bear", "body": "rubik",
    "colors": {"main": "#3e2412", "onMain": "#fff6dc", "page": "#fbe48e", "accent": "#f5b83d", "ink": "#2e1a0c", "muted": "#5f4a2c"},
    "tokens": {
      "--primary": "#3e2412", "--secondary": "#fbe48e", "--white": "#fff6dc", "--accent": "#f5b83d",
      "--announcement": "#58331a", "--black": "#2e1a0c", "--ink-dark": "#24150a", "--small-txt": "#5f4a2c",
      "--surface-soft": "#fdedb5", "--line": "#6c5733", "--badge-ink": "#fff6dc", "--badge-ring": "#fff6dc",
      "--on-dark-muted": "rgb(255 246 220 / 0.7)", "--shadow-card": "0 2px 2.5px #dcc67a", "--g-deep": "50 29 14", "--g-lift": "68 43 25",
      "--g-shade": "45 26 13", "--g-base": "29 17 8", "--g-sheen": "126 108 96", "--radius-card": "22px",
      "--radius-inner": "18px", "--radius-button": "999px", "--ink": "#26160b", "--tint-deep": "28 16 8",
      "--tint-panel": "38 22 11", "--tint-hero": "27 16 8", "--tint-shade": "27 15 8"
    },
    "touches": {"strip": "scallop", "radiusCard": 22, "radiusButton": 999},
    "latin": {"file": "honey-latin.744d16da624e16a8.woff2", "sizeAdjust": 1.034, "ascent": 101.5, "descent": 33.8, "capRatio": 1.03},
    "arabic": {"file": "honey-arabic.86a51b34cb6076f7.woff2", "sizeAdjust": 0.75},
    "intro": {"scale": 1, "digits": [-0.113, 0.137, 0.25]},
    "contrast": {
      "Text on main colour": 13.28, "Icons/labels on tiles": 13.28, "Headings on page": 11.32,
      "Accent with main": 8.05, "Body text on page": 13.07, "Small grey text on page": 6.63,
      "Small grey on tiles": 7.78, "Text on announcement band": 10.23, "Main on soft panels": 12.25
    }
  },
  {
    "id": "candy", "group": "bright", "nameEn": "Candy pop", "body": "rubik",
    "colors": {"main": "#121212", "onMain": "#fff4fb", "page": "#ffbde9", "accent": "#62f0c4", "ink": "#0a0a0a", "muted": "#5e2b4e"},
    "tokens": {
      "--primary": "#121212", "--secondary": "#ffbde9", "--white": "#fff4fb", "--accent": "#62f0c4",
      "--announcement": "#1a1a1a", "--black": "#0a0a0a", "--ink-dark": "#0a0a0a", "--small-txt": "#5e2b4e",
      "--surface-soft": "#ffd8f2", "--line": "#54404d", "--badge-ink": "#fff4fb", "--badge-ring": "#fff4fb",
      "--on-dark-muted": "rgb(255 244 251 / 0.7)", "--shadow-card": "0 2px 2.5px #daa2c8", "--g-deep": "14 14 14", "--g-lift": "25 25 25",
      "--g-shade": "13 13 13", "--g-base": "8 8 8", "--g-sheen": "96 96 96", "--radius-card": "16px",
      "--radius-inner": "12px", "--ink": "#0b0b0b", "--tint-deep": "8 8 8", "--tint-panel": "11 11 11",
      "--tint-hero": "8 8 8", "--tint-shade": "8 8 8"
    },
    "touches": {"strip": "wave", "radiusCard": 16},
    "latin": {"file": "candy-latin.c35e07e0897b1a93.woff2", "sizeAdjust": 0.961, "ascent": 106.6, "descent": 39.1, "capRatio": 0.92},
    "arabic": {"file": "candy-arabic.ee432c406a604bb7.woff2", "sizeAdjust": 1.073}, "arabicPlain": true,
    "intro": {"scale": 0.983, "digits": [-0.108, 0.139, 0.247]},
    "contrast": {
      "Text on main colour": 17.47, "Icons/labels on tiles": 17.47, "Headings on page": 12.23,
      "Accent with main": 13.19, "Body text on page": 12.92, "Small grey text on page": 7.1,
      "Small grey on tiles": 10.14, "Text on announcement band": 16.23, "Main on soft panels": 14.59
    }
  },
  {
    "id": "grape", "group": "bright", "nameEn": "Grape drip", "body": "rubik",
    "colors": {"main": "#3f25ad", "onMain": "#fff8ee", "page": "#e7ddff", "accent": "#ffc9ea", "ink": "#1d1240", "muted": "#504671"},
    "tokens": {
      "--primary": "#3f25ad", "--secondary": "#e7ddff", "--white": "#fff8ee", "--accent": "#ffc9ea",
      "--announcement": "#5935f6", "--black": "#1d1240", "--ink-dark": "#251564", "--small-txt": "#504671",
      "--surface-soft": "#f3eaf6", "--line": "#5a4f79", "--badge-ink": "#fff8ee", "--badge-ring": "#fff8ee",
      "--on-dark-muted": "rgb(255 248 238 / 0.7)", "--shadow-card": "0 2px 2.5px #c9bfe2", "--g-deep": "50 30 138", "--g-lift": "69 44 175",
      "--g-shade": "46 27 126", "--g-base": "30 17 81", "--g-sheen": "126 109 200", "--radius-card": "24px",
      "--radius-inner": "20px", "--radius-button": "999px", "--ink": "#27176b", "--tint-deep": "28 17 78",
      "--tint-panel": "39 23 107", "--tint-hero": "28 16 76", "--tint-shade": "27 16 74"
    },
    "touches": {"strip": "drip", "radiusCard": 24, "radiusButton": 999},
    "latin": {"file": "grape-latin.56c197b66d7db003.woff2", "sizeAdjust": 0.857, "ascent": 113.2, "descent": 50.2, "capRatio": 0.71},
    "arabic": {"file": "grape-arabic.03dbda84452736f2.woff2", "sizeAdjust": 1.019},
    "intro": {"scale": 1, "digits": [-0.004, 0.098, 0.102]},
    "contrast": {
      "Text on main colour": 9.58, "Icons/labels on tiles": 9.58, "Headings on page": 7.78,
      "Accent with main": 7.11, "Body text on page": 13.34, "Small grey text on page": 6.59,
      "Small grey on tiles": 8.11, "Text on announcement band": 11.22, "Main on soft panels": 8.61
    }
  },
  {
    "id": "softserve", "group": "bright", "nameEn": "Soft serve", "body": "alexandria",
    "colors": {"main": "#18418c", "onMain": "#fffaf0", "page": "#fdf0dc", "accent": "#ffad5c", "ink": "#132650", "muted": "#555365"},
    "tokens": {
      "--primary": "#18418c", "--secondary": "#fdf0dc", "--white": "#fffaf0", "--accent": "#ffad5c",
      "--announcement": "#225cc7", "--black": "#132650", "--ink-dark": "#0e2651", "--small-txt": "#555365",
      "--surface-soft": "#fef5e6", "--line": "#59637a", "--badge-ink": "#fffaf0", "--badge-ring": "#fffaf0",
      "--on-dark-muted": "rgb(255 250 240 / 0.7)", "--shadow-card": "0 2px 2.5px #dad2c7", "--g-deep": "19 52 112", "--g-lift": "31 71 143",
      "--g-shade": "18 47 102", "--g-base": "11 31 66", "--g-sheen": "100 128 178", "--radius-card": "22px",
      "--radius-inner": "18px", "--radius-button": "999px", "--ink": "#0f2857", "--tint-deep": "11 29 63",
      "--tint-panel": "15 40 87", "--tint-hero": "11 29 62", "--tint-shade": "10 28 60"
    },
    "touches": {"strip": "dots", "radiusCard": 22, "radiusButton": 999},
    "latin": {"file": "softserve-latin.1fec841483abc28a.woff2", "sizeAdjust": 1.038, "ascent": 103.2, "descent": 31.7, "capRatio": 0.96},
    "arabic": {"file": "softserve-arabic.5c749af03d32e748.woff2", "sizeAdjust": 1.032},
    "intro": {"scale": 1, "digits": [-0.075, 0.136, 0.211]},
    "contrast": {
      "Text on main colour": 9.29, "Icons/labels on tiles": 9.29, "Headings on page": 8.59,
      "Accent with main": 5.24, "Body text on page": 13.14, "Small grey text on page": 6.64,
      "Small grey on tiles": 7.18, "Text on announcement band": 10.95, "Main on soft panels": 8.93
    }
  },
  {
    "id": "velvet", "group": "calm", "nameEn": "Rose velvet", "body": "plex",
    "colors": {"main": "#3b1a17", "onMain": "#fff3f3", "page": "#f8d2da", "accent": "#ff9bb3", "ink": "#28100e", "muted": "#603e41"},
    "tokens": {
      "--primary": "#3b1a17", "--secondary": "#f8d2da", "--white": "#fff3f3", "--accent": "#ff9bb3",
      "--announcement": "#542521", "--black": "#28100e", "--ink-dark": "#220f0d", "--small-txt": "#603e41",
      "--surface-soft": "#fce2e6", "--line": "#664a4b", "--badge-ink": "#fff3f3", "--badge-ring": "#fff3f3",
      "--on-dark-muted": "rgb(255 243 243 / 0.7)", "--shadow-card": "0 2px 2.5px #d9b5bb", "--g-deep": "47 21 18", "--g-lift": "65 33 30",
      "--g-shade": "43 19 17", "--g-base": "28 12 11", "--g-sheen": "124 102 100", "--radius-card": "14px",
      "--radius-inner": "10px", "--ink": "#25100e", "--tint-deep": "27 12 10", "--tint-panel": "37 16 14",
      "--tint-hero": "26 11 10", "--tint-shade": "25 11 10"
    },
    "touches": {"strip": "rule", "radiusCard": 14},
    "latin": {"file": "velvet-latin.51bdd7e7872d8702.woff2", "sizeAdjust": 1.041, "ascent": 100.8, "descent": 33.6, "capRatio": 1.04},
    "arabic": {"file": "velvet-arabic.4bb354ded26e7b05.woff2", "sizeAdjust": 1.012},
    "intro": {"scale": 1, "digits": [-0.157, 0.118, 0.275]},
    "contrast": {
      "Text on main colour": 14.39, "Icons/labels on tiles": 14.39, "Headings on page": 11.31,
      "Accent with main": 7.87, "Body text on page": 13.0, "Small grey text on page": 6.73,
      "Small grey on tiles": 8.56, "Text on announcement band": 11.64, "Main on soft panels": 12.75
    }
  },
  {
    "id": "sweetshop", "group": "bright", "nameEn": "Sweet shop", "body": "rubik",
    "colors": {"main": "#aa0057", "onMain": "#ffffff", "page": "#ffeef4", "accent": "#ffd84a", "ink": "#2b0a1b", "muted": "#6e4a5c"},
    "tokens": {
      "--primary": "#aa0057", "--secondary": "#ffeef4", "--white": "#ffffff", "--accent": "#ffd84a",
      "--announcement": "#cf006b", "--black": "#2b0a1b", "--ink-dark": "#55002c", "--small-txt": "#6e4a5c",
      "--surface-soft": "#fff6fa", "--line": "#6b4e5c", "--badge-ink": "#ffffff", "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)", "--shadow-card": "0 2px 2.5px #dfccd3", "--g-deep": "117 0 60", "--g-lift": "149 8 80",
      "--g-shade": "107 0 55", "--g-base": "69 0 35", "--g-sheen": "182 84 134", "--radius-card": "20px",
      "--radius-inner": "16px", "--radius-button": "999px", "--ink": "#5b002f", "--tint-deep": "66 0 34",
      "--tint-panel": "91 0 47", "--tint-hero": "64 0 33", "--tint-shade": "63 0 32"
    },
    "touches": {"strip": "stripes", "radiusCard": 20, "radiusButton": 999},
    "latin": {"file": "sweetshop-latin.53c3cbb21d9248a0.woff2", "sizeAdjust": 0.861, "ascent": 116.2, "descent": 46.4, "capRatio": 0.86},
    "arabic": {"file": "sweetshop-arabic.fd885f4161c34603.woff2", "sizeAdjust": 0.75}, "arabicPlain": true,
    "intro": {"scale": 1, "digits": [-0.012, 0.083, 0.095]},
    "contrast": {
      "Text on main colour": 7.38, "Icons/labels on tiles": 7.38, "Headings on page": 6.6,
      "Accent with main": 5.33, "Body text on page": 16.17, "Small grey text on page": 6.72,
      "Small grey on tiles": 7.51, "Text on announcement band": 9.19, "Main on soft panels": 6.96
    }
  },
  {
    "id": "bunday", "group": "street", "nameEn": "Bun day", "body": "alexandria",
    "colors": {"main": "#94320a", "onMain": "#fff7e8", "page": "#ffe9c8", "accent": "#ffd23f", "ink": "#2b1406", "muted": "#6b4a33"},
    "tokens": {
      "--primary": "#94320a", "--secondary": "#ffe9c8", "--white": "#fff7e8", "--accent": "#ffd23f",
      "--announcement": "#be410e", "--black": "#2b1406", "--ink-dark": "#4e1b06", "--small-txt": "#6b4a33",
      "--surface-soft": "#fff0d8", "--line": "#6b5440", "--badge-ink": "#fff7e8", "--badge-ring": "#fff7e8",
      "--on-dark-muted": "rgb(255 247 232 / 0.7)", "--shadow-card": "0 2px 2.5px #dfc9ab", "--g-deep": "107 37 8", "--g-lift": "138 52 17",
      "--g-shade": "98 34 7", "--g-base": "63 22 5", "--g-sheen": "174 115 91", "--ink": "#531d06",
      "--tint-deep": "60 21 5", "--tint-panel": "83 29 6", "--tint-hero": "59 20 4", "--tint-shade": "58 20 4"
    },
    "touches": {"strip": "checker", "caps": 1},
    "latin": {"file": "bunday-latin.b8c8308040b5c009.woff2", "sizeAdjust": 0.948, "ascent": 112.4, "descent": 35.3, "capRatio": 0.94},
    "arabic": {"file": "bunday-arabic.776eaf7ffd4705b6.woff2", "sizeAdjust": 1.15},
    "intro": {"scale": 1, "digits": [-0.055, 0.088, 0.143]},
    "contrast": {
      "Text on main colour": 7.25, "Icons/labels on tiles": 7.25, "Headings on page": 6.52,
      "Accent with main": 5.35, "Body text on page": 14.72, "Small grey text on page": 6.69,
      "Small grey on tiles": 7.44, "Text on announcement band": 8.88, "Main on soft panels": 6.88
    }
  },
  {
    "id": "fiesta", "group": "bright", "nameEn": "Fiesta", "body": "alexandria",
    "colors": {"main": "#121212", "onMain": "#ffffff", "page": "#4fd66a", "accent": "#ff4fc8", "ink": "#0a0a0a", "muted": "#173a20"},
    "tokens": {
      "--primary": "#121212", "--secondary": "#4fd66a", "--white": "#ffffff", "--accent": "#ff4fc8",
      "--announcement": "#1a1a1a", "--black": "#0a0a0a", "--ink-dark": "#0a0a0a", "--small-txt": "#173a20",
      "--surface-soft": "#a7eab4", "--line": "#1f4727", "--badge-ink": "#ffffff", "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)", "--shadow-card": "0 2px 2.5px #45b75c", "--g-deep": "14 14 14", "--g-lift": "25 25 25",
      "--g-shade": "13 13 13", "--g-base": "8 8 8", "--g-sheen": "96 96 96", "--radius-card": "14px",
      "--radius-inner": "10px", "--ink": "#0b0b0b", "--tint-deep": "8 8 8", "--tint-panel": "11 11 11",
      "--tint-hero": "8 8 8", "--tint-shade": "8 8 8"
    },
    "touches": {"strip": "stripes", "caps": 1, "radiusCard": 14},
    "latin": {"file": "fiesta-latin.e2b538c4cf977d8f.woff2", "sizeAdjust": 0.837, "ascent": 125.4, "descent": 41.8, "capRatio": 0.86},
    "arabic": {"file": "garden-arabic.3fa2327378e054c7.woff2", "sizeAdjust": 1.15},
    "intro": {"scale": 1, "digits": [-0.037, 0.018, 0.055]},
    "contrast": {
      "Text on main colour": 18.73, "Icons/labels on tiles": 18.73, "Headings on page": 9.95,
      "Accent with main": 6.43, "Body text on page": 10.52, "Small grey text on page": 6.71,
      "Small grey on tiles": 12.63, "Text on announcement band": 17.4, "Main on soft panels": 13.44
    }
  }
];
