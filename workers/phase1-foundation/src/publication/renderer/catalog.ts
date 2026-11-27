import { renderBusinessMasthead } from "./profile";

export type PublicCatalogExperienceInput = {
  businessId: string;
  businessName?: string;
  market?: string;
  payloadUrl: string;
  language: "en" | "ar";
  offersHtml?: string;
};

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
})[character]!);

function safeCatalogUrl(value: string): string {
  if (!value || /[\u0000-\u0020\\]/.test(value)) throw new TypeError("Catalog payload URL is invalid.");
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError("Catalog payload URL must be an absolute HTTPS URL or a same-origin path.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new TypeError("Catalog payload URL must be an absolute HTTPS URL or a same-origin path.");
  }
  return url.href;
}

function localized(language: "en" | "ar", english: string, arabic: string): string {
  return language === "ar" ? arabic : english;
}

/** Renders the catalog and cart views; the caller wraps its existing profile view and wires the shared view panels. */
export function renderCatalogExperience(input: PublicCatalogExperienceInput): string {
  const payloadUrl = safeCatalogUrl(input.payloadUrl);
  const businessId = escapeHtml(input.businessId);
  const businessName = escapeHtml(input.businessName || "Business");
  const direction = input.language === "ar" ? "rtl" : "ltr";
  const catalogLabel = input.language === "ar" ? "المنتجات" : "Catalog";
  const cartLabel = input.language === "ar" ? "السلة" : "Cart";
  const menuLabel = localized(input.language, "Menu", "القائمة");
  const title = localized(input.language, "Find your next favorite.", "اكتشف مفضّلك القادم.");
  const searchLabel = localized(input.language, "Search catalog", "ابحث في القائمة");
  const searchPlaceholder = localized(input.language, "Search coffee, pastries, and more", "ابحث عن المنتجات");
  const categoriesLabel = localized(input.language, "Browse categories", "تصفح الفئات");
  const recommendedLabel = localized(input.language, "Recommended", "مقترحة لك");
  const unavailable = input.language === "ar" ? "الكتالوج غير متاح مؤقتاً." : "Catalog is temporarily unavailable.";
  const empty = input.language === "ar" ? "سلتك فارغة." : "Your cart is empty.";
  const noMatches = input.language === "ar" ? "لا توجد منتجات مطابقة." : "No products match your search.";
  const cartNotice = input.language === "ar" ? "يؤكد النشاط التجاري السعر والتوافر النهائيين." : "The business confirms final price and availability.";
  const escapeMastheadText = (value: unknown): string => escapeHtml(String(value ?? ""));
  return `<nav class="business-views" aria-label="${escapeHtml(localized(input.language, "Business views", "طرق العرض"))}" data-public-view-nav>
<button type="button" id="public-view-profile" data-public-view-target="profile" aria-label="${escapeHtml(localized(input.language, "Profile", "الملف"))}" aria-controls="public-profile-view" aria-pressed="true"><span class="business-view-icon business-view-icon--profile" aria-hidden="true"></span><span class="sr-only">${escapeHtml(localized(input.language, "Profile", "الملف"))}</span></button>
<button type="button" id="public-view-catalog" data-public-view-target="catalog" aria-label="${escapeHtml(catalogLabel)}" aria-controls="public-catalog-view" aria-pressed="false"><span class="business-view-icon business-view-icon--catalog" aria-hidden="true"></span><span class="sr-only">${escapeHtml(catalogLabel)}</span></button>
<button type="button" id="public-view-cart" data-public-view-target="cart" aria-label="${escapeHtml(cartLabel)}" aria-controls="public-cart-view" aria-pressed="false"><span class="business-view-icon business-view-icon--cart" aria-hidden="true"></span><span class="sr-only">${escapeHtml(cartLabel)}</span><span data-cart-count aria-label="0" hidden>0</span></button>
</nav>
<section id="public-catalog-view" class="business-catalog-view" data-public-view-panel="catalog" hidden dir="${direction}" data-catalog-experience data-business-id="${businessId}" data-catalog-url="${escapeHtml(payloadUrl)}">
${renderBusinessMasthead(input.market, escapeMastheadText)}
<div class="catalog-intro"><p class="catalog-breadcrumb"><span>${businessName}</span><span aria-hidden="true">/</span><span>${escapeHtml(menuLabel)}</span></p><h2>${escapeHtml(title)}</h2>
<div class="catalog-search" role="search"><label><span class="sr-only">${escapeHtml(searchLabel)}</span><input type="search" data-catalog-search autocomplete="off" placeholder="${escapeHtml(searchPlaceholder)}"></label><button type="button" class="catalog-filter" data-catalog-filter aria-label="${escapeHtml(localized(input.language, "Clear search and category filters", "مسح البحث وتصنيف المنتجات"))}" title="${escapeHtml(localized(input.language, "Clear filters", "مسح عوامل التصفية"))}" disabled><span class="catalog-filter-glyph" aria-hidden="true"></span></button></div>
<p class="catalog-status" data-catalog-status role="status" aria-live="polite"></p></div>
${input.offersHtml ? `<div class="catalog-offers">${input.offersHtml}</div>` : ""}
<section class="catalog-category-section"><header class="catalog-section-heading"><h3>${escapeHtml(categoriesLabel)}</h3><span data-catalog-category-count></span></header>
<div data-catalog-categories role="group" aria-label="${escapeHtml(input.language === "ar" ? "تصنيفات المنتجات" : "Product categories")}"></div></section>
<section class="catalog-product-section"><header class="catalog-section-heading"><h3>${escapeHtml(recommendedLabel)}</h3><span data-catalog-result-count></span></header>
<p class="catalog-empty" data-catalog-empty role="status" aria-live="polite" hidden>${escapeHtml(noMatches)}</p><div data-catalog-products></div></section>
</section>
<section id="public-cart-view" data-public-view-panel="cart" hidden dir="${direction}">
${renderBusinessMasthead(input.market, escapeMastheadText)}<h2>${escapeHtml(cartLabel)}</h2><p data-cart-status role="status" aria-live="polite">${escapeHtml(empty)}</p><div data-cart-lines></div><p>${escapeHtml(cartNotice)}</p>
<button type="button" data-cart-prepare>${escapeHtml(localized(input.language, "Prepare WhatsApp message", "إعداد رسالة واتساب"))}</button>
<a data-cart-whatsapp hidden rel="noopener noreferrer">${escapeHtml(localized(input.language, "Continue to WhatsApp", "المتابعة إلى واتساب"))}</a>
</section>
<script>${catalogViewScript(unavailable, input.language, recommendedLabel)}</script>`;
}

function catalogViewScript(unavailable: string, language: "en" | "ar", recommendedLabel: string): string {
  const messages = JSON.stringify({ unavailable, soldOut: localized(language, "Unavailable", "غير متوفر"), add: localized(language, "Add", "أضف"), hiddenPrice: localized(language, "Price on request", "السعر عند الطلب") })
    .replace(/</g, "\\u003c");
  return `(function(){
const root=document.querySelector('[data-catalog-experience]');
if(!root)return;
const messages=${messages};
const language=${JSON.stringify(language)};
let catalogPromise;
const productsNode=root.querySelector('[data-catalog-products]');
const categoriesNode=root.querySelector('[data-catalog-categories]');
const statusNode=root.querySelector('[data-catalog-status]');
const searchNode=root.querySelector('[data-catalog-search]');
const emptyNode=root.querySelector('[data-catalog-empty]');
const categoryCountNode=root.querySelector('[data-catalog-category-count]');
const resultCountNode=root.querySelector('[data-catalog-result-count]');
const resultHeadingNode=root.querySelector('.catalog-product-section .catalog-section-heading h3');
const cartCountNode=document.querySelector('[data-cart-count]');
const filterButton=root.querySelector('[data-catalog-filter]');
let selectedCategory='';
function isRecord(value){return !!value&&typeof value==='object'&&!Array.isArray(value)}
function safeText(value){return typeof value==='string'?value.trim():''}
function localized(value){if(typeof value==='string')return value;if(!isRecord(value))return '';return safeText(value[language])||safeText(value.en)}
function isCatalog(value){return isRecord(value)&&value.schemaVersion===1&&value.businessId===root.dataset.businessId&&value.currency==='EGP'&&Array.isArray(value.products)&&Array.isArray(value.categories)}
function money(value){return new Intl.NumberFormat(${JSON.stringify(language === "ar" ? "ar-EG" : "en-EG")},{style:'currency',currency:'EGP',maximumFractionDigits:2}).format(value/100)}
function addProduct(product,card){
const options={};
card.querySelectorAll('select[data-option-id]').forEach(function(select){options[select.dataset.optionId]=select.value});
const quantity=Number(card.querySelector('input[data-quantity]').value||1);
const detail={productId:product.id,selectedOptions:options,quantity:quantity};
if(product.priceVisible===true&&Number.isSafeInteger(product.priceMinorUnits))detail.priceMinorUnits=product.priceMinorUnits;
root.dispatchEvent(new CustomEvent('nextap:catalog-add',{bubbles:true,detail:detail}));
}
function renderCategories(catalog){
categoriesNode.replaceChildren();
const all=document.createElement('button');all.type='button';all.className='catalog-category catalog-category--all';all.setAttribute('aria-pressed','true');all.dataset.categoryFilter='';const allLabel=document.createElement('span');allLabel.textContent=${JSON.stringify(language === "ar" ? "الكل" : "All")};all.append(allLabel);categoriesNode.append(all);
(catalog.categories||[]).forEach(function(category){if(!isRecord(category)||typeof category.id!=='string')return;const button=document.createElement('button');button.type='button';button.className='catalog-category';button.dataset.categoryFilter=category.id;button.dataset.categoryName=localized(category.name);button.setAttribute('aria-pressed','false');const matchingProduct=(catalog.products||[]).find(function(product){return isRecord(product)&&Array.isArray(product.categories)&&product.categories.includes(category.id)&&safeText(product.imageUrl)&&safeImageUrl(safeText(product.imageUrl))});if(matchingProduct){const image=document.createElement('img');image.src=safeText(matchingProduct.imageUrl);image.alt='';image.loading='lazy';button.append(image)}const label=document.createElement('span');label.textContent=localized(category.name);button.append(label);categoriesNode.append(button)});
if(categoryCountNode)categoryCountNode.textContent=String((catalog.categories||[]).length);
if(categoriesNode.dataset.bound!=='true'){categoriesNode.dataset.bound='true';categoriesNode.addEventListener('click',function(event){const button=event.target.closest('button[data-category-filter]');if(!button)return;categoriesNode.querySelectorAll('button').forEach(function(option){option.setAttribute('aria-pressed',String(option===button))});selectedCategory=button.dataset.categoryFilter;filterProducts()})}
}
function filterProducts(){
const query=searchNode?safeText(searchNode.value).toLocaleLowerCase():'';
let visibleCount=0;
productsNode.querySelectorAll('[data-product-categories]').forEach(function(card){const categories=card.dataset.productCategories?card.dataset.productCategories.split(' '):[];const matchesCategory=!selectedCategory||categories.includes(selectedCategory);const matchesSearch=!query||(card.dataset.searchText||'').includes(query);card.hidden=!(matchesCategory&&matchesSearch);if(!card.hidden)visibleCount+=1});
if(emptyNode)emptyNode.hidden=visibleCount>0;
if(resultCountNode)resultCountNode.textContent=String(visibleCount);
if(resultHeadingNode){const selected=categoriesNode.querySelector('button[aria-pressed="true"][data-category-filter]:not([data-category-filter=""])');const categoryName=selected?.dataset.categoryName||'';resultHeadingNode.textContent=categoryName?${JSON.stringify(localized(language,"Recommended in ","مقترحة في "))}+categoryName:${JSON.stringify(recommendedLabel)}}
if(filterButton)filterButton.disabled=!selectedCategory&&!query;
}
function renderProducts(catalog){
productsNode.replaceChildren();
catalog.products.filter(function(product){return isRecord(product)&&product.visible!==false&&typeof product.id==='string'&&(typeof product.name==='string'||isRecord(product.name))}).forEach(function(product){
const card=document.createElement('article');card.className='catalog-product';card.dataset.productCategories=Array.isArray(product.categories)?product.categories.join(' '):'';
const imageUrl=safeText(product.imageUrl);if(imageUrl&&safeImageUrl(imageUrl)){const image=document.createElement('img');image.loading='lazy';image.alt='';image.src=imageUrl;card.append(image)}
const body=document.createElement('div');body.className='catalog-product__body';
const heading=document.createElement('div');heading.className='catalog-product__heading';
const title=document.createElement('h3');title.textContent=localized(product.name);heading.append(title);
if(product.priceVisible===true&&Number.isSafeInteger(product.priceMinorUnits)&&product.priceMinorUnits>=0){const price=document.createElement('p');price.className='catalog-product__price';price.textContent=money(product.priceMinorUnits);heading.append(price)}
body.append(heading);
const description=localized(product.description);if(description){const summary=document.createElement('p');summary.className='catalog-product__description';summary.textContent=description;body.append(summary)}
const labels=isRecord(product.statusLabels)?product.statusLabels:{};const status=safeText(labels[${JSON.stringify(language)}])||safeText(labels.en);if(status){const badge=document.createElement('p');badge.className='catalog-product__status';badge.textContent=status;card.append(badge)}
const choices=Array.isArray(product.options)?product.options:[];choices.filter(isRecord).forEach(function(option){
const optionValues=Array.isArray(option.choices)?option.choices:Array.isArray(option.values)?option.values:[];if(!optionValues.length)return;
const label=document.createElement('label');label.className='catalog-product__option';label.textContent=localized(option.name);
const select=document.createElement('select');select.dataset.optionId=String(option.id||'');
optionValues.filter(isRecord).forEach(function(choice){const optionNode=document.createElement('option');optionNode.value=String(choice.id||'');optionNode.textContent=localized(choice.label);select.append(optionNode)});
label.append(select);body.append(label);
});
const quantityLabel=document.createElement('label');quantityLabel.className='catalog-product__quantity';quantityLabel.textContent=${JSON.stringify(localized(language,"Quantity","الكمية"))};
const quantity=document.createElement('input');quantity.type='number';quantity.min='1';quantity.max='99';quantity.step='1';quantity.value='1';quantity.dataset.quantity='';quantityLabel.append(quantity);body.append(quantityLabel);
const add=document.createElement('button');add.type='button';add.className='catalog-product__add';add.textContent='+';add.setAttribute('aria-label',messages.add+' '+localized(product.name));add.disabled=product.available===false||product.status==='unavailable';if(add.disabled)add.setAttribute('aria-label',localized(product.name)+' — '+messages.soldOut);add.addEventListener('click',function(){addProduct(product,card)});body.append(add);
card.append(body);
card.dataset.searchText=[localized(product.name),description,status].join(' ').toLocaleLowerCase();
productsNode.append(card);
});
filterProducts();
document.dispatchEvent(new CustomEvent('nextap:catalog-loaded',{detail:{businessId:root.dataset.businessId,catalog:catalog}}));
}
if(searchNode)searchNode.addEventListener('input',filterProducts);
if(filterButton)filterButton.addEventListener('click',function(){if(searchNode)searchNode.value='';selectedCategory='';categoriesNode.querySelectorAll('button').forEach(function(button){button.setAttribute('aria-pressed',String(button.dataset.categoryFilter===''))});filterProducts();searchNode?.focus()});
function safeImageUrl(value){if(value.startsWith('/')&&!value.startsWith('//'))return true;try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password}catch{return false}}
function loadCatalog(){
if(!catalogPromise){
statusNode.textContent='';
catalogPromise=fetch(root.dataset.catalogUrl,{credentials:'omit',cache:'force-cache'}).then(function(response){if(!response.ok)throw new Error('catalog_fetch_failed');return response.json()}).then(function(value){if(!isCatalog(value))throw new Error('catalog_payload_invalid');renderCategories(value);renderProducts(value);return value}).catch(function(){statusNode.textContent=messages.unavailable;catalogPromise=null;throw new Error('catalog_unavailable')});
}
return catalogPromise;
}
const viewButtons=Array.from(document.querySelectorAll('[data-public-view-target]'));
function switchView(button){
const view=button.dataset.publicViewTarget;
document.querySelectorAll('[data-public-view-panel]').forEach(function(panel){panel.hidden=panel.dataset.publicViewPanel!==view});
viewButtons.forEach(function(tab){tab.setAttribute('aria-pressed',String(tab===button))});
if(view==='catalog')loadCatalog().catch(function(){});
if(view==='cart')document.dispatchEvent(new CustomEvent('nextap:cart-open',{detail:{businessId:root.dataset.businessId}}));
}
viewButtons.forEach(function(button){button.addEventListener('click',function(){switchView(button)})});
let swipeStart;
document.addEventListener('touchstart',function(event){
  swipeStart=undefined;
  if(event.touches.length!==1||!(event.target instanceof Element))return;
  if(event.target.closest('a,button,label,input,select,textarea,summary,[contenteditable]'))return;
  const panel=event.target.closest('[data-public-view-panel]:not([hidden])');
  if(!panel)return;
  const touch=event.touches[0];
  swipeStart={x:touch.clientX,y:touch.clientY,view:panel.dataset.publicViewPanel};
},{passive:true});
document.addEventListener('touchcancel',function(){swipeStart=undefined},{passive:true});
document.addEventListener('touchend',function(event){
  const start=swipeStart;
  swipeStart=undefined;
  if(!start||event.touches.length||event.changedTouches.length!==1)return;
  const touch=event.changedTouches[0];
  const deltaX=touch.clientX-start.x;
  const deltaY=touch.clientY-start.y;
  if(Math.abs(deltaX)<64||Math.abs(deltaX)<1.5*Math.abs(deltaY))return;
  const activeIndex=viewButtons.findIndex(function(button){return button.dataset.publicViewTarget===start.view&&button.getAttribute('aria-pressed')==='true'});
  if(activeIndex<0)return;
  const direction=deltaX<0?1:-1;
  const nextButton=viewButtons[activeIndex+direction];
  if(nextButton)switchView(nextButton);
},{passive:true});
document.addEventListener('nextap:cart-updated',function(event){
if(!isRecord(event.detail)||event.detail.businessId!==root.dataset.businessId)return;
const count=Number.isSafeInteger(event.detail.lineCount)?event.detail.lineCount:0;
cartCountNode.textContent=String(count);cartCountNode.setAttribute('aria-label',String(count));cartCountNode.hidden=count===0;
});
document.querySelector('[data-cart-prepare]').addEventListener('click',function(){document.dispatchEvent(new CustomEvent('nextap:cart-prepare',{detail:{businessId:root.dataset.businessId}}))});
})();`;
}
