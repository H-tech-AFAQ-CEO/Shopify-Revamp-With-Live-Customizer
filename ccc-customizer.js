/**
 * ============================================================
 * Controlled Chaos Combat — Product Customizer JS
 * File:    assets/ccc-customizer.js
 * Version: 1.0
 *
 * OVERVIEW
 * --------
 * Handles all client-side logic for the product customizer:
 *   1. Variant resolution when options change
 *   2. Live preview (image, price, availability) updates via AJAX
 *   3. AJAX Add-to-Cart with success/error feedback
 *   4. Thumbnail strip interaction
 *   5. Colour swatch → image overlay visual
 *
 * ARCHITECTURE
 * ------------
 * Exported as window.CCCCustomizer so the Liquid section can
 * boot each instance independently:
 *   CCCCustomizer.init(sectionId)
 *
 * One VariantController instance is created per section.
 * No global state; no framework dependency.
 *
 * BROWSER SUPPORT
 * ---------------
 * Modern evergreens (Chrome 90+, Firefox 88+, Safari 14+).
 * No IE11. Uses fetch(), Promise, optional chaining.
 * ============================================================
 */

(function () {
  'use strict';

  /* ─────────────────────────────────────────────────────────
   * UTILITY HELPERS
   * ───────────────────────────────────────────────────────── */

  /**
   * Debounce — prevents rapid-fire calls (e.g. slider dragging).
   * @param {Function} fn
   * @param {number}   delay ms
   */
  function debounce(fn, delay) {
    let t;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  /**
   * Announce a message to screen readers via an aria-live region.
   * Creates the region if it doesn't exist yet.
   * @param {string} message
   */
  function srAnnounce(message) {
    let region = document.getElementById('ccc-sr-announcer');
    if (!region) {
      region = document.createElement('div');
      region.id = 'ccc-sr-announcer';
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      region.setAttribute('aria-atomic', 'true');
      region.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)';
      document.body.appendChild(region);
    }
    region.textContent = '';            // force re-read
    requestAnimationFrame(() => {
      region.textContent = message;
    });
  }

  /* ─────────────────────────────────────────────────────────
   * VARIANT CONTROLLER
   * ───────────────────────────────────────────────────────── */

  class VariantController {
    /**
     * @param {string} sectionId  – Shopify section ID string
     */
    constructor(sectionId) {
      this.sectionId   = sectionId;
      this.product     = null;   // Parsed product JSON
      this.variants    = [];     // Flat list of all variants
      this.selected    = {};     // { optionIndex: value }
      this.activeVariant = null; // Currently resolved variant object

      this._bindElements();
      this._loadProduct();
    }

    /* ── DOM References ── */
    _bindElements() {
      const s = this.sectionId;
      this.el = {
        section:      document.querySelector(`[data-section-id="${s}"]`),
        previewImg:   document.getElementById(`ccc-preview-img-${s}`),
        colorOverlay: document.getElementById(`ccc-color-overlay-${s}`),
        imgLoader:    document.getElementById(`ccc-img-loader-${s}`),
        variantInput: document.getElementById(`ccc-variant-id-${s}`),
        formVariant:  document.getElementById(`ccc-form-variant-${s}`),
        priceRow:     document.getElementById(`ccc-price-row-${s}`),
        atcBtn:       document.getElementById(`ccc-atc-btn-${s}`),
        atcLabel:     document.getElementById(`ccc-atc-label-${s}`),
        atcBtnPrice:  document.getElementById(`ccc-atc-price-${s}`),
        atcSpinner:   document.querySelector(`#ccc-atc-btn-${s} .ccc-atc-btn__spinner`),
        availability: document.getElementById(`ccc-availability-${s}`),
        previewDot:   document.getElementById(`ccc-preview-dot-${s}`),
        form:         document.getElementById(`ccc-atc-form-${s}`),
        thumbs:       document.querySelectorAll(`#ccc-image-stage-${s} ~ * .ccc-thumb,
                        [data-section-id="${s}"] .ccc-thumb`),
      };
    }

    /* ── Load product data from embedded JSON ── */
    _loadProduct() {
      const jsonEl = document.getElementById(`ccc-product-json-${this.sectionId}`);
      if (!jsonEl) {
        console.warn('[CCCCustomizer] Product JSON not found for section', this.sectionId);
        return;
      }
      try {
        this.product  = JSON.parse(jsonEl.textContent);
        this.variants = this.product.variants;
      } catch (e) {
        console.error('[CCCCustomizer] Failed to parse product JSON', e);
        return;
      }

      /* Seed selected values from first available variant */
      const first = this.variants.find(v => v.available) || this.variants[0];
      if (first) {
        this.activeVariant = first;
        first.options.forEach((val, idx) => {
          this.selected[idx] = val;
        });
      }

      this._bindOptionListeners();
      this._bindThumbListeners();
      this._bindFormSubmit();
    }

    /* ── Option change listeners (pills + swatches) ── */
    _bindOptionListeners() {
      const optionGroups = this.el.section.querySelectorAll('.ccc-option-group');
      optionGroups.forEach(group => {
        const optIndex = parseInt(group.dataset.optionIndex, 10);
        const inputs   = group.querySelectorAll('input[type="radio"]');

        inputs.forEach(input => {
          input.addEventListener('change', () => {
            this.selected[optIndex] = input.value;
            this._updateSelectedLabels(group, input.value);
            this._resolveVariant();
          });
        });

        /* Visual-only: keep pill/swatch selected class in sync */
        const labels = group.querySelectorAll('.ccc-pill, .ccc-swatch');
        labels.forEach(label => {
          label.addEventListener('click', () => {
            labels.forEach(l => {
              l.classList.remove('is-selected');
              const inp = l.querySelector('input');
              if (inp) inp.setAttribute('aria-checked', 'false');
            });
            label.classList.add('is-selected');
            const inp = label.querySelector('input');
            if (inp) inp.setAttribute('aria-checked', 'true');
          });
        });
      });
    }

    /* ── Thumbnail strip listeners ── */
    _bindThumbListeners() {
      const thumbs = this.el.section.querySelectorAll('.ccc-thumb');
      thumbs.forEach(thumb => {
        thumb.addEventListener('click', () => {
          const src    = thumb.dataset.src;
          const srcset = thumb.dataset.srcset;
          const alt    = thumb.dataset.alt;
          this._swapImage(src, srcset, alt);
          thumbs.forEach(t => {
            t.classList.remove('is-active');
            t.setAttribute('aria-pressed', 'false');
          });
          thumb.classList.add('is-active');
          thumb.setAttribute('aria-pressed', 'true');
        });
      });
    }

    /* ── AJAX Add-to-Cart ── */
    _bindFormSubmit() {
      if (!this.el.form) return;

      this.el.form.addEventListener('submit', async (e) => {
        e.preventDefault();

        if (!this.activeVariant || !this.activeVariant.available) return;

        this._setAtcLoading(true);

        try {
          const response = await fetch('/cart/add.js', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id:       this.activeVariant.id,
              quantity: 1,
            }),
          });

          if (!response.ok) throw new Error(`Cart error ${response.status}`);

          const item = await response.json();
          this._onAddSuccess(item);

        } catch (err) {
          console.error('[CCCCustomizer] Add to cart failed', err);
          this._onAddError();
        } finally {
          this._setAtcLoading(false);
        }
      });
    }

    /* ─────────────────────────────────────────────────────
     * VARIANT RESOLUTION
     * ───────────────────────────────────────────────────── */

    /**
     * Find the variant that matches all current selections.
     * Updates the page on match; shows "unavailable" on no match.
     */
    _resolveVariant() {
      const selectedValues = Object.values(this.selected);

      const match = this.variants.find(v =>
        v.options.every((opt, idx) => opt === selectedValues[idx])
      );

      if (match) {
        this.activeVariant = match;
        this._updatePage(match);
      } else {
        /* No exact variant — mark unavailable */
        this._setUnavailable();
      }

      /* Pulse the preview dot to signal a change */
      this._pulsePreviewDot();
    }

    /* ─────────────────────────────────────────────────────
     * PAGE UPDATE HELPERS
     * ───────────────────────────────────────────────────── */

    /**
     * Master update: price, image, availability, URL.
     * @param {object} variant
     */
    _updatePage(variant) {
      this._updatePrice(variant);
      this._updateVariantInputs(variant.id);
      this._updateAvailability(variant.available);
      this._updateOrderPreview();
      this._updateURL(variant.id);

      /* Swap image if the variant has a specific image */
      if (variant.featured_image) {
        const fi = variant.featured_image;
        const src = fi.src.replace(/\.(jpg|jpeg|png|gif|webp)/, '_900x.$1');
        this._swapImage(src, '', fi.alt || '');
      }
    }

    _updatePrice(variant) {
      if (!this.el.priceRow) return;

      let html;
      if (variant.compare_at_price && variant.compare_at_price > variant.price) {
        const saving = variant.compare_at_price - variant.price;
        html = `
          <span class="ccc-price-original">${this._money(variant.compare_at_price)}</span>
          <span class="ccc-price-sale">${this._money(variant.price)}</span>
          <span class="ccc-badge-sale">SAVE ${this._money(saving)}</span>
        `;
      } else {
        html = `<span class="ccc-price">${this._money(variant.price)}</span>`;
      }

      this.el.priceRow.innerHTML = html;
      if (this.el.atcBtnPrice) {
        this.el.atcBtnPrice.textContent = this._money(variant.price);
      }
    }

    _updateVariantInputs(id) {
      if (this.el.variantInput) this.el.variantInput.value = id;
      if (this.el.formVariant)  this.el.formVariant.value  = id;
    }

    _updateAvailability(available) {
      if (!this.el.availability) return;
      const dot   = this.el.availability.querySelector('.ccc-availability__dot');
      const label = this.el.availability.querySelector('span:last-child');

      if (available) {
        if (dot)   { dot.className = 'ccc-availability__dot ccc-availability__dot--in'; }
        if (label) { label.textContent = 'In stock'; }
        if (this.el.atcBtn) {
          this.el.atcBtn.disabled = false;
          this.el.atcBtn.removeAttribute('aria-disabled');
        }
        if (this.el.atcLabel) { this.el.atcLabel.textContent = 'Add to cart'; }
      } else {
        if (dot)   { dot.className = 'ccc-availability__dot ccc-availability__dot--out'; }
        if (label) { label.textContent = 'Out of stock'; }
        if (this.el.atcBtn) {
          this.el.atcBtn.disabled = true;
          this.el.atcBtn.setAttribute('aria-disabled', 'true');
        }
        if (this.el.atcLabel) { this.el.atcLabel.textContent = 'Out of stock'; }
        srAnnounce('Selected variant is out of stock');
      }
    }

    _setUnavailable() {
      this._updateAvailability(false);
      if (this.el.atcLabel) this.el.atcLabel.textContent = 'Unavailable';
    }

    /**
     * Push variant to URL without a reload — improves sharing + back-nav.
     * @param {number} variantId
     */
    _updateURL(variantId) {
      const url = new URL(window.location.href);
      url.searchParams.set('variant', variantId);
      window.history.replaceState({}, '', url.toString());
    }

    /**
     * Update the "Your build" order preview card rows.
     */
    _updateOrderPreview() {
      if (!this.activeVariant) return;

      Object.keys(this.selected).forEach((idx) => {
        const el = document.getElementById(`ccc-summary-${this.sectionId}-${idx}`);
        if (el) el.textContent = this.selected[idx];
      });

      const priceEl = document.getElementById(`ccc-summary-price-${this.sectionId}`);
      if (priceEl && this.activeVariant) {
        priceEl.textContent = this._money(this.activeVariant.price);
      }
    }

    /**
     * Update inline selected-value label for each option group.
     * @param {Element} group
     * @param {string}  value
     */
    _updateSelectedLabels(group, value) {
      const optIndex = group.dataset.optionIndex;
      const el = document.getElementById(`ccc-opt-val-${this.sectionId}-${optIndex}`);
      if (el) el.textContent = value;
    }

    /* ─────────────────────────────────────────────────────
     * IMAGE SWAP
     * ───────────────────────────────────────────────────── */

    /**
     * Crossfade to a new image src.
     * Shows a spinner during the load for perceived speed.
     * @param {string} src
     * @param {string} srcset
     * @param {string} alt
     */
    _swapImage(src, srcset, alt) {
      const img    = this.el.previewImg;
      const loader = this.el.imgLoader;
      if (!img) return;

      if (loader) loader.hidden = false;

      const newImg = new Image();
      newImg.onload = () => {
        img.src = src;
        if (srcset) img.srcset = srcset;
        img.alt = alt;
        img.classList.add('ccc-img-fade');
        if (loader) loader.hidden = true;
        setTimeout(() => img.classList.remove('ccc-img-fade'), 300);
      };
      newImg.onerror = () => {
        if (loader) loader.hidden = true;
      };
      newImg.src = src;
    }

    /* ─────────────────────────────────────────────────────
     * ADD-TO-CART FEEDBACK
     * ───────────────────────────────────────────────────── */

    _setAtcLoading(loading) {
      if (!this.el.atcBtn) return;
      if (loading) {
        this.el.atcBtn.disabled = true;
        if (this.el.atcLabel)   this.el.atcLabel.hidden   = true;
        if (this.el.atcSpinner) this.el.atcSpinner.hidden  = false;
      } else {
        this.el.atcBtn.disabled = false;
        if (this.el.atcLabel)   this.el.atcLabel.hidden   = false;
        if (this.el.atcSpinner) this.el.atcSpinner.hidden  = true;
      }
    }

    _onAddSuccess(item) {
      srAnnounce(`${item.product_title} added to your cart`);

      /* Brief label change to confirm add */
      if (this.el.atcLabel) {
        this.el.atcLabel.textContent = 'Added ✓';
        setTimeout(() => {
          if (this.el.atcLabel) this.el.atcLabel.textContent = 'Add to cart';
        }, 2000);
      }

      /* Trigger Shopify's mini-cart drawer if the theme supports it */
      document.dispatchEvent(new CustomEvent('cart:refresh', { bubbles: true }));

      /* Update cart count badge if present */
      this._refreshCartCount();
    }

    _onAddError() {
      srAnnounce('Could not add item to cart. Please try again.');
      if (this.el.atcLabel) {
        this.el.atcLabel.textContent = 'Error — retry';
        setTimeout(() => {
          if (this.el.atcLabel) this.el.atcLabel.textContent = 'Add to cart';
        }, 3000);
      }
    }

    /**
     * Fetch cart JSON and update any count badges in the theme header.
     */
    async _refreshCartCount() {
      try {
        const r = await fetch('/cart.js');
        const cart = await r.json();
        document.querySelectorAll('[data-cart-count], .cart-count, .CartCount').forEach(el => {
          el.textContent = cart.item_count;
        });
      } catch (_) { /* non-critical */ }
    }

    /* ─────────────────────────────────────────────────────
     * MISC
     * ───────────────────────────────────────────────────── */

    /**
     * Pulse the live-preview status dot.
     */
    _pulsePreviewDot() {
      const dot = this.el.previewDot;
      if (!dot) return;
      dot.classList.remove('ccc-dot-pulse');
      void dot.offsetWidth; // force reflow to restart animation
      dot.classList.add('ccc-dot-pulse');
    }

    /**
     * Format Shopify price integer (cents) → currency string.
     * Respects the store's currency symbol set in global `Shopify.currency`.
     * @param {number} cents
     */
    _money(cents) {
      const symbol = (window.Shopify && window.Shopify.currency && window.Shopify.currency.symbol) || '$';
      return symbol + (cents / 100).toFixed(2);
    }
  }

  /* ─────────────────────────────────────────────────────────
   * PUBLIC API
   * ───────────────────────────────────────────────────────── */

  window.CCCCustomizer = {
    _instances: {},

    /**
     * Boot a VariantController for the given section ID.
     * Safe to call multiple times (idempotent).
     * @param {string} sectionId
     */
    init(sectionId) {
      if (this._instances[sectionId]) return;
      this._instances[sectionId] = new VariantController(sectionId);
    },

    /**
     * Retrieve a live controller instance (for external integration).
     * @param {string} sectionId
     * @returns {VariantController|undefined}
     */
    getInstance(sectionId) {
      return this._instances[sectionId];
    },
  };

})();
