// Templates 26 to 38 of the guest site template catalog, in catalog order (chefgreen to plum): data only. All but plum (owner, Dec 29) converted from
// docs/mockups/guest-templates/data/templates-v2.json (owner-approved tokens, touches, heading font metrics and contrast); site-templates.ts owns the type, the full ordered list and the lookup.
import type { SiteTemplate } from "./site-templates";
export const siteTemplatesPart3: SiteTemplate[] = [
  {
    "id": "chefgreen", "group": "calm", "nameEn": "Chef's green", "body": "plex",
    "colors": {"main": "#0a311b", "onMain": "#fff8ee", "page": "#f9e7d6", "accent": "#f47a2e", "ink": "#1a241c", "muted": "#595143"},
    "tokens": {
      "--primary": "#0a311b", "--secondary": "#f9e7d6", "--white": "#fff8ee", "--accent": "#f47a2e",
      "--announcement": "#0e4626", "--black": "#1a241c", "--ink-dark": "#061c10", "--small-txt": "#595143",
      "--surface-soft": "#fcf0e2", "--line": "#5d5e54", "--badge-ink": "#fff8ee", "--badge-ring": "#fff8ee",
      "--on-dark-muted": "rgb(255 248 238 / 0.7)", "--shadow-card": "0 2px 2.5px #d8caba", "--g-deep": "8 39 22", "--g-lift": "17 55 34",
      "--g-shade": "7 36 20", "--g-base": "5 23 13", "--g-sheen": "91 117 102", "--radius-card": "18px",
      "--radius-inner": "14px", "--ink": "#061e11", "--tint-deep": "5 22 12", "--tint-panel": "6 30 17",
      "--tint-hero": "4 22 12", "--tint-shade": "4 21 12"
    },
    "touches": {"strip": "ticket", "radiusCard": 18},
    "latin": {"file": "chefgreen-latin.8cca60ca0e3fad07.woff2", "sizeAdjust": 0.996, "ascent": 105.4, "descent": 35.1, "capRatio": 1.0},
    "arabic": null,
    "intro": {"scale": 1, "digits": [-0.062, 0.119, 0.182]},
    "contrast": {
      "Text on main colour": 13.56, "Icons/labels on tiles": 13.56, "Headings on page": 11.87,
      "Accent with main": 5.22, "Body text on page": 13.27, "Small grey text on page": 6.5,
      "Small grey on tiles": 7.42, "Text on announcement band": 10.36, "Main on soft panels": 12.74
    }
  },
  {
    "id": "paprika", "group": "bold", "nameEn": "Paprika red", "body": "alexandria",
    "colors": {"main": "#ab1c18", "onMain": "#fff6ea", "page": "#fff1e2", "accent": "#ffd9c4", "ink": "#1a1a1a", "muted": "#5e4a42"},
    "tokens": {
      "--primary": "#ab1c18", "--secondary": "#fff1e2", "--white": "#fff6ea", "--accent": "#ffd9c4",
      "--announcement": "#cf241e", "--black": "#1a1a1a", "--ink-dark": "#550e0c", "--small-txt": "#5e4a42",
      "--surface-soft": "#fff4e6", "--line": "#5f5a56", "--badge-ink": "#fff6ea", "--badge-ring": "#fff6ea",
      "--on-dark-muted": "rgb(255 246 234 / 0.7)", "--shadow-card": "0 2px 2.5px #ddd1c4", "--g-deep": "117 20 17", "--g-lift": "149 32 28",
      "--g-shade": "107 18 15", "--g-base": "69 12 10", "--g-sheen": "182 101 98", "--radius-card": "24px",
      "--radius-inner": "20px", "--radius-button": "999px", "--ink": "#5b100d", "--tint-deep": "66 11 9",
      "--tint-panel": "91 16 13", "--tint-hero": "64 11 9", "--tint-shade": "63 11 9"
    },
    "touches": {"strip": "dots", "radiusCard": 24, "radiusButton": 999},
    "latin": {"file": "paprika-latin.2ba3ebff4b3ae1f2.woff2", "sizeAdjust": 1.041, "ascent": 100.8, "descent": 33.6, "capRatio": 1.04},
    "arabic": {"file": "softserve-arabic.5c749af03d32e748.woff2", "sizeAdjust": 1.032},
    "intro": {"scale": 1, "digits": [-0.036, 0.129, 0.164]},
    "contrast": {
      "Text on main colour": 6.74, "Icons/labels on tiles": 6.74, "Headings on page": 6.5,
      "Accent with main": 5.49, "Body text on page": 15.69, "Small grey text on page": 7.47,
      "Small grey on tiles": 7.74, "Text on announcement band": 8.37, "Main on soft panels": 6.64
    }
  },
  {
    "id": "chocorange", "group": "bold", "nameEn": "Choco orange", "body": "rubik",
    "colors": {"main": "#421c18", "onMain": "#fff3e6", "page": "#fde9d6", "accent": "#ff6a2c", "ink": "#2d150c", "muted": "#6a4c3f"},
    "tokens": {
      "--primary": "#421c18", "--secondary": "#fde9d6", "--white": "#fff3e6", "--accent": "#ff6a2c",
      "--announcement": "#5e2822", "--black": "#2d150c", "--ink-dark": "#26100e", "--small-txt": "#6a4c3f",
      "--surface-soft": "#feeede", "--line": "#6b5549", "--badge-ink": "#fff3e6", "--badge-ring": "#fff3e6",
      "--on-dark-muted": "rgb(255 243 230 / 0.7)", "--shadow-card": "0 2px 2.5px #dec9b8", "--g-deep": "53 22 19", "--g-lift": "72 35 31",
      "--g-shade": "48 20 18", "--g-base": "31 13 11", "--g-sheen": "128 103 100", "--radius-card": "20px",
      "--radius-inner": "16px", "--ink": "#29110f", "--tint-deep": "30 13 11", "--tint-panel": "41 17 15",
      "--tint-hero": "29 12 11", "--tint-shade": "28 12 10"
    },
    "touches": {"strip": "wave", "radiusCard": 20},
    "latin": {"file": "chocorange-latin.3b498175c8556dbf.woff2", "sizeAdjust": 0.972, "ascent": 108.0, "descent": 36.0, "capRatio": 1.04},
    "arabic": {"file": "grape-arabic.03dbda84452736f2.woff2", "sizeAdjust": 1.019},
    "ui": {"sizeAdjust": 1.168, "ascent": 108.0, "descent": 36.0},
    "intro": {"scale": 1, "digits": [-0.18, 0.093, 0.272]},
    "contrast": {
      "Text on main colour": 13.62, "Icons/labels on tiles": 13.62, "Headings on page": 12.62,
      "Accent with main": 5.21, "Body text on page": 14.54, "Small grey text on page": 6.55,
      "Small grey on tiles": 7.07, "Text on announcement band": 10.66, "Main on soft panels": 13.11
    }
  },
  {
    "id": "satori", "group": "calm", "nameEn": "Cake red", "body": "plex",
    "colors": {"main": "#8e0f1c", "onMain": "#ffffff", "page": "#fbf3ee", "accent": "#f5c2c7", "ink": "#2a0d10", "muted": "#6a4a4c"},
    "tokens": {
      "--primary": "#8e0f1c", "--secondary": "#fbf3ee", "--white": "#ffffff", "--accent": "#f5c2c7",
      "--announcement": "#ca1528", "--black": "#2a0d10", "--ink-dark": "#520910", "--small-txt": "#6a4a4c",
      "--surface-soft": "#fdf9f6", "--line": "#695253", "--badge-ink": "#ffffff", "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)", "--shadow-card": "0 2px 2.5px #dcd0cd", "--g-deep": "114 12 22", "--g-lift": "145 22 35",
      "--g-shade": "104 11 20", "--g-base": "67 7 13", "--g-sheen": "179 94 103", "--radius-card": "16px",
      "--radius-inner": "12px", "--ink": "#580911", "--tint-deep": "64 7 13", "--tint-panel": "88 9 17",
      "--tint-hero": "62 7 12", "--tint-shade": "61 6 12"
    },
    "touches": {"strip": "rule", "radiusCard": 16},
    "latin": {"file": "satori-latin.13cc49df0add5af0.woff2", "sizeAdjust": 0.989, "ascent": 104.4, "descent": 37.1, "capRatio": 0.99},
    "arabic": {"file": "satori-arabic.bf853ffb15a9fd25.woff2", "sizeAdjust": 1.149},
    "intro": {"scale": 1, "digits": [-0.099, 0.134, 0.232]},
    "contrast": {
      "Text on main colour": 9.39, "Icons/labels on tiles": 9.39, "Headings on page": 8.57,
      "Accent with main": 6.01, "Body text on page": 16.46, "Small grey text on page": 7.1,
      "Small grey on tiles": 7.79, "Text on announcement band": 11.15, "Main on soft panels": 8.97
    }
  },
  {
    "id": "cookieblue", "group": "bright", "nameEn": "Cookie blue", "body": "alexandria",
    "colors": {"main": "#2639a8", "onMain": "#ffffff", "page": "#fbefc4", "accent": "#ffd447", "ink": "#121c55", "muted": "#5a5640"},
    "tokens": {
      "--primary": "#2639a8", "--secondary": "#fbefc4", "--white": "#ffffff", "--accent": "#ffd447",
      "--announcement": "#3651ef", "--black": "#121c55", "--ink-dark": "#162161", "--small-txt": "#5a5640",
      "--surface-soft": "#fdf7e2", "--line": "#585b76", "--badge-ink": "#ffffff", "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)", "--shadow-card": "0 2px 2.5px #d8cfb3", "--g-deep": "30 46 134", "--g-lift": "45 63 171",
      "--g-shade": "28 42 123", "--g-base": "18 27 79", "--g-sheen": "110 122 197", "--radius-card": "20px",
      "--radius-inner": "16px", "--radius-button": "999px", "--ink": "#182368", "--tint-deep": "17 26 76",
      "--tint-panel": "24 35 104", "--tint-hero": "17 25 74", "--tint-shade": "16 25 72"
    },
    "touches": {"strip": "scallop", "radiusCard": 20, "radiusButton": 999},
    "latin": {"file": "cookieblue-latin.e5a0f4afa1acd99e.woff2", "sizeAdjust": 1.105, "ascent": 95.0, "descent": 31.7, "capRatio": 0.95},
    "arabic": {"file": "softserve-arabic.5c749af03d32e748.woff2", "sizeAdjust": 1.032},
    "intro": {"scale": 0.973, "digits": [-0.076, 0.167, 0.243]},
    "contrast": {
      "Text on main colour": 9.4, "Icons/labels on tiles": 9.4, "Headings on page": 8.17,
      "Accent with main": 6.61, "Body text on page": 13.79, "Small grey text on page": 6.42,
      "Small grey on tiles": 7.39, "Text on announcement band": 11.17, "Main on soft panels": 8.77
    }
  },
  {
    "id": "menublue", "group": "calm", "nameEn": "Menu blue", "body": "plex",
    "colors": {"main": "#2f4d8c", "onMain": "#fffaf0", "page": "#f6ead0", "accent": "#f4d29c", "ink": "#18223c", "muted": "#575241"},
    "tokens": {
      "--primary": "#2f4d8c", "--secondary": "#f6ead0", "--white": "#fffaf0", "--accent": "#f4d29c",
      "--announcement": "#436dc7", "--black": "#18223c", "--ink-dark": "#1b2d51", "--small-txt": "#575241",
      "--surface-soft": "#faf2e0", "--line": "#5b5e68", "--badge-ink": "#fffaf0", "--badge-ring": "#fffaf0",
      "--on-dark-muted": "rgb(255 250 240 / 0.7)", "--shadow-card": "0 2px 2.5px #d5ccba", "--g-deep": "38 62 112", "--g-lift": "53 82 143",
      "--g-shade": "34 56 102", "--g-base": "22 36 66", "--g-sheen": "116 136 178", "--radius-card": "18px",
      "--radius-inner": "14px", "--radius-button": "999px", "--ink": "#1d3057", "--tint-deep": "21 35 63",
      "--tint-panel": "29 48 87", "--tint-hero": "21 34 62", "--tint-shade": "20 33 60"
    },
    "touches": {"scriptFont": 1, "radiusCard": 18, "radiusButton": 999},
    "latin": {"file": "menublue-latin.b75216c33355c50c.woff2", "sizeAdjust": 0.975, "ascent": 107.7, "descent": 35.9, "capRatio": 1.04},
    "arabic": {"file": "menublue-arabic.656b367b74b85ec4.woff2", "sizeAdjust": 1.15},
    "ui": {"sizeAdjust": 1.171, "ascent": 107.7, "descent": 35.9},
    "intro": {"scale": 1, "digits": [-0.064, 0.139, 0.204]},
    "contrast": {
      "Text on main colour": 7.88, "Icons/labels on tiles": 7.88, "Headings on page": 6.87,
      "Accent with main": 5.68, "Body text on page": 13.2, "Small grey text on page": 6.55,
      "Small grey on tiles": 7.51, "Text on announcement band": 9.55, "Main on soft panels": 7.36
    }
  },
  {
    "id": "cherrypink", "group": "bright", "nameEn": "Cherry pink", "body": "rubik",
    "colors": {"main": "#a01228", "onMain": "#ffffff", "page": "#ffe3ea", "accent": "#ffc2d1", "ink": "#2b0a12", "muted": "#6c4651"},
    "tokens": {
      "--primary": "#a01228", "--secondary": "#ffe3ea", "--white": "#ffffff", "--accent": "#ffc2d1",
      "--announcement": "#cc1733", "--black": "#2b0a12", "--ink-dark": "#540915", "--small-txt": "#6c4651",
      "--surface-soft": "#fff1f4", "--line": "#6b4b53", "--badge-ink": "#ffffff", "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)", "--shadow-card": "0 2px 2.5px #dfc2ca", "--g-deep": "115 13 29", "--g-lift": "147 23 43",
      "--g-shade": "105 12 26", "--g-base": "68 8 17", "--g-sheen": "181 95 108", "--radius-card": "22px",
      "--radius-inner": "18px", "--radius-button": "999px", "--ink": "#590a16", "--tint-deep": "65 7 16",
      "--tint-panel": "89 10 22", "--tint-hero": "63 7 16", "--tint-shade": "62 7 15"
    },
    "touches": {"strip": "drip", "radiusCard": 22, "radiusButton": 999},
    "latin": {"file": "cherrypink-latin.bf6d5dda7120a5ce.woff2", "sizeAdjust": 1.041, "ascent": 100.8, "descent": 33.6, "capRatio": 1.04},
    "arabic": {"file": "honey-arabic.86a51b34cb6076f7.woff2", "sizeAdjust": 0.75},
    "intro": {"scale": 1, "digits": [-0.095, 0.179, 0.274]},
    "contrast": {
      "Text on main colour": 8.04, "Icons/labels on tiles": 8.04, "Headings on page": 6.67,
      "Accent with main": 5.32, "Body text on page": 15.09, "Small grey text on page": 6.62,
      "Small grey on tiles": 7.98, "Text on announcement band": 9.82, "Main on soft panels": 7.33
    }
  },
  {
    "id": "candycart", "group": "calm", "nameEn": "Candy cart", "body": "plex",
    "colors": {"main": "#7c1030", "onMain": "#fff7f8", "page": "#fde6ee", "accent": "#cbb8ff", "ink": "#2b0a14", "muted": "#6a4652"},
    "tokens": {
      "--primary": "#7c1030", "--secondary": "#fde6ee", "--white": "#fff7f8", "--accent": "#cbb8ff",
      "--announcement": "#b01744", "--black": "#2b0a14", "--ink-dark": "#48091c", "--small-txt": "#6a4652",
      "--surface-soft": "#feeef3", "--line": "#6a4c55", "--badge-ink": "#fff7f8", "--badge-ring": "#fff7f8",
      "--on-dark-muted": "rgb(255 247 248 / 0.7)", "--shadow-card": "0 2px 2.5px #ddc5cd", "--g-deep": "99 13 38", "--g-lift": "128 23 54",
      "--g-shade": "91 12 35", "--g-base": "58 8 23", "--g-sheen": "167 95 116", "--radius-card": "16px",
      "--radius-inner": "12px", "--ink": "#4d0a1e", "--tint-deep": "56 7 22", "--tint-panel": "77 10 30",
      "--tint-hero": "55 7 21", "--tint-shade": "53 7 21"
    },
    "touches": {"strip": "scallop", "radiusCard": 16},
    "latin": {"file": "candycart-latin.dd97bae4d220e8d0.woff2", "sizeAdjust": 0.972, "ascent": 108.0, "descent": 36.0, "capRatio": 1.04},
    "arabic": {"file": "velvet-arabic.4bb354ded26e7b05.woff2", "sizeAdjust": 1.012},
    "intro": {"scale": 1, "digits": [-0.074, 0.11, 0.184]},
    "contrast": {
      "Text on main colour": 10.09, "Icons/labels on tiles": 10.09, "Headings on page": 8.98,
      "Accent with main": 6.0, "Body text on page": 15.33, "Small grey text on page": 6.79,
      "Small grey on tiles": 7.63, "Text on announcement band": 6.52, "Main on soft panels": 9.49
    }
  },
  {
    "id": "sprout", "group": "bold", "nameEn": "Sprout green", "body": "alexandria",
    "colors": {"main": "#0c6631", "onMain": "#ffffff", "page": "#f4f4ef", "accent": "#d4f24a", "ink": "#0f0f0f", "muted": "#555550"},
    "tokens": {
      "--primary": "#0c6631", "--secondary": "#f4f4ef", "--white": "#ffffff", "--accent": "#d4f24a",
      "--announcement": "#0e7c3d", "--black": "#0f0f0f", "--ink-dark": "#063219", "--small-txt": "#555550",
      "--surface-soft": "#fafaf7", "--line": "#545452", "--badge-ink": "#ffffff", "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)", "--shadow-card": "0 2px 2.5px #d2d2cd", "--g-deep": "8 70 34", "--g-lift": "17 92 49",
      "--g-shade": "7 64 31", "--g-base": "5 41 20", "--g-sheen": "91 142 113", "--radius-card": "12px",
      "--radius-inner": "8px", "--radius-button": "999px", "--ink": "#06361b", "--tint-deep": "5 39 19",
      "--tint-panel": "6 54 27", "--tint-hero": "4 38 19", "--tint-shade": "4 37 18"
    },
    "touches": {"radiusButton": 999, "radiusCard": 12},
    "latin": {"file": "sprout-latin.1022e7199c374e66.woff2", "sizeAdjust": 1.015, "ascent": 103.4, "descent": 34.5, "capRatio": 0.96},
    "arabic": {"file": "sprout-arabic.fa145bf56ccfe68c.woff2", "sizeAdjust": 0.957},
    "intro": {"scale": 0.967, "digits": [-0.038, 0.167, 0.205]},
    "contrast": {
      "Text on main colour": 7.09, "Icons/labels on tiles": 7.09, "Headings on page": 6.43,
      "Accent with main": 5.61, "Body text on page": 17.37, "Small grey text on page": 6.79,
      "Small grey on tiles": 7.5, "Text on announcement band": 8.72, "Main on soft panels": 6.78
    }
  },
  {
    "id": "freshprep", "group": "bold", "nameEn": "Fresh prep", "body": "alexandria",
    "colors": {"main": "#173419", "onMain": "#fffdf5", "page": "#e4f3c4", "accent": "#ff7a2f", "ink": "#132a1a", "muted": "#485639"},
    "tokens": {
      "--primary": "#173419", "--secondary": "#e4f3c4", "--white": "#fffdf5", "--accent": "#ff7a2f",
      "--announcement": "#214a24", "--black": "#132a1a", "--ink-dark": "#0d1e0e", "--small-txt": "#485639",
      "--surface-soft": "#f2f8dc", "--line": "#52664d", "--badge-ink": "#fffdf5", "--badge-ring": "#fffdf5",
      "--on-dark-muted": "rgb(255 253 245 / 0.7)", "--shadow-card": "0 2px 2.5px #c5d5aa", "--g-deep": "18 42 20", "--g-lift": "30 58 32",
      "--g-shade": "17 38 18", "--g-base": "11 24 12", "--g-sheen": "100 119 101", "--radius-card": "16px",
      "--radius-inner": "12px", "--ink": "#0e2010", "--tint-deep": "10 23 11", "--tint-panel": "14 32 16",
      "--tint-hero": "10 23 11", "--tint-shade": "10 22 11"
    },
    "touches": {"strip": "zigzag", "caps": 1, "radiusCard": 16},
    "latin": {"file": "freshprep-latin.b8d0e3117f8a4607.woff2", "sizeAdjust": 0.767, "ascent": 136.9, "descent": 45.6, "capRatio": 0.94},
    "arabic": {"file": "freshprep-arabic.f6967d670c13a8ad.woff2", "sizeAdjust": 0.986},
    "ui": {"sizeAdjust": 0.997, "ascent": 136.9, "descent": 45.6},
    "intro": {"scale": 1, "digits": [-0.021, 0.082, 0.103]},
    "contrast": {
      "Text on main colour": 13.38, "Icons/labels on tiles": 13.38, "Headings on page": 11.62,
      "Accent with main": 5.24, "Body text on page": 13.04, "Small grey text on page": 6.72,
      "Small grey on tiles": 7.74, "Text on announcement band": 9.96, "Main on soft panels": 12.48
    }
  },
  {
    "id": "streetyellow", "group": "street", "nameEn": "Street yellow", "body": "alexandria",
    "colors": {"main": "#111111", "onMain": "#ffffff", "page": "#ffd84a", "accent": "#ff4a3d", "ink": "#111111", "muted": "#4a3d10"},
    "tokens": {
      "--primary": "#111111", "--secondary": "#ffd84a", "--white": "#ffffff", "--accent": "#ff4a3d",
      "--announcement": "#181818", "--black": "#111111", "--ink-dark": "#0a0a0a", "--small-txt": "#4a3d10",
      "--surface-soft": "#ffeca4", "--line": "#584d22", "--badge-ink": "#ffffff", "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)", "--shadow-card": "0 2px 2.5px #dbba41", "--g-deep": "14 14 14", "--g-lift": "24 24 24",
      "--g-shade": "12 12 12", "--g-base": "8 8 8", "--g-sheen": "96 96 96", "--radius-card": "6px",
      "--radius-inner": "2px", "--radius-button": "6px", "--ink": "#0b0b0b", "--tint-deep": "8 8 8",
      "--tint-panel": "11 11 11", "--tint-hero": "7 7 7", "--tint-shade": "7 7 7"
    },
    "touches": {"strip": "checker", "caps": 1, "radiusCard": 6, "radiusButton": 6},
    "latin": {"file": "streetyellow-latin.18209b1f1281bfd8.woff2", "sizeAdjust": 0.897, "ascent": 114.1, "descent": 41.9, "capRatio": 0.94},
    "arabic": {"file": "garden-arabic.3fa2327378e054c7.woff2", "sizeAdjust": 1.15},
    "ui": {"sizeAdjust": 1.166, "ascent": 114.1, "descent": 41.9},
    "intro": {"scale": 1, "digits": [-0.049, 0.062, 0.111]},
    "contrast": {
      "Text on main colour": 18.88, "Icons/labels on tiles": 18.88, "Headings on page": 13.64,
      "Accent with main": 5.66, "Body text on page": 13.64, "Small grey text on page": 7.72,
      "Small grey on tiles": 10.68, "Text on announcement band": 17.76, "Main on soft panels": 15.99
    }
  },
  {
    "id": "tangerine", "group": "street", "nameEn": "Tangerine", "body": "alexandria",
    "colors": {"main": "#1a1a1a", "onMain": "#fff4ea", "page": "#ff9a52", "accent": "#ffd2b0", "ink": "#0a0a0a", "muted": "#3d2414"},
    "tokens": {
      "--primary": "#1a1a1a", "--secondary": "#ff9a52", "--white": "#fff4ea", "--accent": "#ffd2b0",
      "--announcement": "#252525", "--black": "#0a0a0a", "--ink-dark": "#0f0f0f", "--small-txt": "#3d2414",
      "--surface-soft": "#ffc79e", "--line": "#543520", "--badge-ink": "#fff4ea", "--badge-ring": "#fff4ea",
      "--on-dark-muted": "rgb(255 244 234 / 0.7)", "--shadow-card": "0 2px 2.5px #da8447", "--g-deep": "21 21 21", "--g-lift": "33 33 33",
      "--g-shade": "19 19 19", "--g-base": "12 12 12", "--g-sheen": "102 102 102", "--radius-card": "0px",
      "--radius-inner": "0px", "--radius-button": "0px", "--radius-tile": "0px", "--radius-sheet": "8px",
      "--ink": "#101010", "--tint-deep": "12 12 12", "--tint-panel": "16 16 16", "--tint-hero": "11 11 11",
      "--tint-shade": "11 11 11"
    },
    "touches": {"strip": "rule", "radiusCard": 0, "radiusButton": 0, "radiusTile": 0},
    "latin": {"file": "tangerine-latin.0e2c61ac72611c89.woff2", "sizeAdjust": 0.631, "ascent": 145.2, "descent": 76.7, "capRatio": 0.59},
    "arabic": {"file": "tangerine-arabic.e18e95681e19575b.woff2", "sizeAdjust": 0.941},
    "uiPlain": true,
    "intro": {"scale": 0.936, "digits": [-0.103, 0.161, 0.264]},
    "contrast": {
      "Text on main colour": 16.06, "Icons/labels on tiles": 16.06, "Headings on page": 8.28,
      "Accent with main": 12.51, "Body text on page": 9.42, "Small grey text on page": 6.84,
      "Small grey on tiles": 13.27, "Text on announcement band": 14.15, "Main on soft panels": 11.53
    }
  },
  {
    "id": "plum", "group": "calm", "nameEn": "Plum", "body": null,
    "colors": {"main": "#3a2340", "onMain": "#fbf6f7", "page": "#ecdfe3", "accent": "#efb4bd", "ink": "#221625", "muted": "#66566a"},
    "tokens": {
      "--primary": "#3a2340", "--secondary": "#ecdfe3", "--white": "#fbf6f7", "--accent": "#efb4bd",
      "--announcement": "#55365d", "--black": "#221625", "--ink-dark": "#221425", "--small-txt": "#66566a",
      "--surface-soft": "#f4ebed", "--line": "#5f525e", "--badge-ink": "#fbf6f7", "--badge-ring": "#fbf6f7",
      "--on-dark-muted": "rgb(251 246 247 / 0.7)", "--shadow-card": "0 2px 2.5px #cec1c7", "--g-deep": "46 28 51", "--g-lift": "64 42 70",
      "--g-shade": "42 26 47", "--g-base": "27 16 30", "--g-sheen": "123 108 127", "--ink": "#241628",
      "--tint-deep": "26 16 29", "--tint-panel": "36 22 40", "--tint-hero": "26 15 28", "--tint-shade": "25 15 28"
    },
    "touches": {},
    "latin": null,
    "arabic": null,
    "intro": {"scale": 1, "digits": null},
    "contrast": {
      "Text on main colour": 13.13, "Icons/labels on tiles": 13.13, "Headings on page": 10.86,
      "Accent with main": 7.99, "Body text on page": 13.42, "Small grey text on page": 5.23,
      "Small grey on tiles": 6.32, "Text on announcement band": 9.47, "Main on soft panels": 12.01
    }
  }
];
