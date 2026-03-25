# Controlled Chaos Combat — Shopify Upgrade Handoff Guide

**Version:** 1.0  
**Prepared for:** Controlled Chaos Combat  
**Store:** controlledchaoscombat.com  

---

## What was built

Four deliverables in one codebase upgrade:

| Deliverable | Status | Files |
|---|---|---|
| Refreshed theme / layout | ✅ | `assets/ccc-theme.css` |
| Optimised product pages | ✅ | `sections/ccc-product-page.liquid` |
| Streamlined checkout | ✅ | CSS rules in `ccc-theme.css` + express checkout in product page |
| Real-time product customizer | ✅ | `sections/product-customizer.liquid` + `assets/ccc-customizer.js` + `assets/ccc-customizer.css` |

---

## File map — where everything lives

```
ccc-shopify/
├── sections/
│   ├── product-customizer.liquid   ← The interactive customizer block
│   └── ccc-product-page.liquid     ← Full product page template with
│                                      USPs, specs, JSON-LD, sticky ATC
├── assets/
│   ├── ccc-customizer.js           ← AJAX variant resolution + cart
│   ├── ccc-customizer.css          ← Customizer-specific styles
│   └── ccc-theme.css               ← Global brand overrides (typography,
│                                      nav, hero, checkout, footer)
└── HANDOFF.md                      ← This document
```

---

## Installation — step by step

### Step 1 — Upload assets

In Shopify Admin → **Online Store → Themes → Edit code**:

1. Open the **Assets** folder
2. Click **Add a new asset** (top right of asset list)
3. Upload these three files:
   - `assets/ccc-customizer.js`
   - `assets/ccc-customizer.css`
   - `assets/ccc-theme.css`

### Step 2 — Upload sections

1. Open the **Sections** folder
2. Click **Add a new section**
3. Upload:
   - `sections/product-customizer.liquid`
   - `sections/ccc-product-page.liquid`

### Step 3 — Inject global CSS into layout

Open `layout/theme.liquid`. Find the closing `</head>` tag and add **directly before it**:

```liquid
{{ 'ccc-theme.css' | asset_url | stylesheet_tag }}
```

This loads the brand overrides on every page.

### Step 4 — Add the customizer to product pages

**Option A — Shopify Customizer (recommended, no code)**

1. Go to **Online Store → Themes → Customise**
2. Navigate to a product page
3. Click **Add section**
4. Find **CCC Product Customizer** in the list
5. Set **Product** to the desired product (or leave blank to auto-detect on product pages)
6. Save

**Option B — Code (for default product template)**

Open `templates/product.json` (or `templates/product.liquid`) and insert:

```json
{
  "type": "product-customizer",
  "settings": {}
}
```

into the `sections` array, then add `"product-customizer"` to the `order` array.

### Step 5 — Checkout Custom CSS (optional but recommended)

In Shopify Admin → **Settings → Checkout → Branding**:

Paste into the **Custom CSS** field:

```css
/* CCC Brand Checkout */
.Breadcrumb { font-family: 'Barlow', sans-serif; }
.Button--primary { background: #c0392b !important; }
.Button--primary:hover { background: #96281b !important; }
.OrderSummary__headingContent { font-family: 'Barlow Condensed', sans-serif; text-transform: uppercase; }
```

### Step 6 — Enable Google Fonts (if not already loaded)

The `ccc-theme.css` imports Barlow and Barlow Condensed from Google Fonts. If your store's CSP blocks external font sources, self-host the fonts and update the `@import` at the top of `ccc-theme.css` accordingly.

---

## How the customizer works

```
User selects option (colour / size)
        │
        ▼
ccc-customizer.js resolves matching variant from product JSON
        │
        ├── Updates price display (server-side money format)
        ├── Updates "Your build" order preview card
        ├── Swaps product image (if variant has a specific image)
        ├── Updates availability dot + ATC button state
        └── Pushes ?variant=ID to URL (no reload — preserves sharability)
        
User clicks "Add to cart"
        │
        ▼
AJAX POST to /cart/add.js
        │
        ├── Success → label flashes "Added ✓", fires cart:refresh event
        └── Error   → label shows "Error — retry" for 3s
```

No external libraries required. Vanilla JS only.

---

## Customising colour swatches

The swatch colour is set via CSS custom property `--swatch-color` on each label. Pre-mapped values are in `ccc-customizer.css` under the `/* Known swatch aliases */` comment:

```css
.ccc-swatch[title="Black"]     { --swatch-color: #111111; }
.ccc-swatch[title="Red"]       { --swatch-color: #c0392b; }
.ccc-swatch[title="Blood Red"] { --swatch-color: #7b0d1e; }
/* Add more as needed: */
.ccc-swatch[title="Navy"]      { --swatch-color: #001f5b; }
```

The `title` attribute is the exact variant option value as set in Shopify Admin → Products → Variants.

---

## Adding new variants in Shopify

1. Go to **Products → [Your product] → Variants**
2. Add the new option (e.g. a new colour called "Cobalt")
3. In `ccc-customizer.css`, add a swatch alias:
   ```css
   .ccc-swatch[title="Cobalt"] { --swatch-color: #0047AB; }
   ```
4. Upload the updated CSS file
5. No JS or Liquid changes needed — the customizer auto-discovers all variants from the product JSON

---

## Adding/changing product images per variant

In Shopify Admin → **Products → [Product] → Media**:

- Upload the variant-specific image
- Link it to the variant by clicking the image → "Attach to variant"

The customizer will automatically swap to this image when that variant is selected (the JS checks `variant.featured_image`).

---

## SEO considerations

| Element | How it's handled |
|---|---|
| **Product title / price** | Server-rendered in `<h1>` and `<span>` — fully crawlable |
| **Product description** | Server-rendered in `<details>` — crawlable without JS |
| **JSON-LD schema** | Injected in `ccc-product-page.liquid` — gives Google rich results (price, availability, brand) |
| **Variant URL** | `?variant=ID` pushed via `history.replaceState` — Googlebot can index variant pages |
| **Images** | Responsive `srcset` on all product images; LCP image has `fetchpriority="high"` |
| **Core Web Vitals** | LCP image loads eagerly; no render-blocking scripts; CSS inlined per section |

**Do not** wrap the product title in JS-only renders. Always keep the `<h1>` in the Liquid template.

---

## Performance checklist post-launch

Run **PageSpeed Insights** (https://pagespeed.web.dev) on both mobile and desktop. Target scores:

| Metric | Target |
|---|---|
| Performance score | ≥ 85 |
| LCP | < 2.5s |
| CLS | < 0.1 |
| FID / INP | < 200ms |

**If performance drops:**
1. Check that `ccc-theme.css` Google Fonts `@import` hasn't been duplicated
2. Verify the customizer JS only loads on product pages (it's included in the section, not globally)
3. Confirm product images use `.webp` format (Shopify CDN converts automatically with `image_url`)

---

## Testing checklist

### Desktop (Chrome, Firefox, Safari)
- [ ] Colour swatches change and pulse the preview dot
- [ ] Size pills highlight on selection
- [ ] "Your build" card updates in real time
- [ ] Out-of-stock variants disable the ATC button
- [ ] Add to cart succeeds and shows "Added ✓"
- [ ] URL updates with `?variant=` on each selection
- [ ] Image swaps when a variant with a specific image is selected
- [ ] Thumbnail strip switches images
- [ ] Product description accordion opens/closes

### Mobile (iOS Safari, Android Chrome)
- [ ] Two-column layout collapses to single column
- [ ] Sticky ATC bar appears when main button scrolls off screen
- [ ] Swatch tap targets are ≥ 44×44px
- [ ] No horizontal scroll on any page
- [ ] Express checkout buttons (Shop Pay) render correctly

### Accessibility
- [ ] Tab through all controls with keyboard only
- [ ] Screen reader announces availability changes (aria-live)
- [ ] Colour swatches have `title` attributes
- [ ] All images have meaningful `alt` text
- [ ] Focus ring is visible on all interactive elements

---

## Who to contact for changes

| Area | File(s) to edit |
|---|---|
| Swatch colours | `assets/ccc-customizer.css` → swatch aliases |
| Button copy / labels | `sections/product-customizer.liquid` → button text |
| Trust badges | `sections/product-customizer.liquid` → `.ccc-trust-row` |
| Specs table | `sections/ccc-product-page.liquid` → `.ccc-specs__table` |
| USP copy | `sections/ccc-product-page.liquid` → `.ccc-usp` blocks |
| Global brand colours | `assets/ccc-theme.css` → `:root` variables |
| Cart / checkout styles | `assets/ccc-theme.css` → section 6 |
| AJAX cart logic | `assets/ccc-customizer.js` → `_bindFormSubmit()` |

All files are heavily commented — look for the section headers in caps (e.g. `/* ── ADD-TO-CART FEEDBACK ── */`).

---

*This handoff guide is part of the Controlled Chaos Combat v1.0 Shopify upgrade package.*
