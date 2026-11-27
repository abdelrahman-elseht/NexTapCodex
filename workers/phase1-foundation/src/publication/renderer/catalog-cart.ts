export type CatalogCartScriptInput = {
  businessId: string;
  language: "en" | "ar";
  whatsappNumber?: string;
};

function escapeScriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/** Renders the same-device cart adapter for the static, content-addressed catalog shell. */
export function renderCatalogCartScript(input: CatalogCartScriptInput): string {
  const config = escapeScriptJson({
    businessId: input.businessId,
    language: input.language,
    whatsappNumber: (input.whatsappNumber ?? "").replace(/[^+\d]/g, "").replace(/^\+/, ""),
    messages: input.language === "ar" ? {
      empty: "سلتك فارغة.", expired: "انتهت صلاحية سلتك المحفوظة.",
      unavailable: "هذا المنتج لم يعد متاحاً. راجع اختيارك قبل المتابعة.",
      changed: "تغير السعر أو الخيارات. راجع المنتج قبل المتابعة.",
      prepare: "تأكد من المنتجات والكميات قبل المتابعة.",
      quantity: "الكمية", remove: "إزالة", continue: "المتابعة إلى واتساب",
      storageUnavailable: "لا يمكن حفظ السلة على هذا الجهاز. ستفقدها عند إعادة تحميل الصفحة.",
    } : {
      empty: "Your cart is empty.", expired: "Your saved cart has expired.",
      unavailable: "This product is no longer available. Review it before continuing.",
      changed: "The price or options changed. Review this product before continuing.",
      prepare: "Review products and quantities before continuing.",
      quantity: "Quantity", remove: "Remove", continue: "Continue to WhatsApp",
      storageUnavailable: "This device could not save your cart. It will be lost when you reload the page.",
    },
  });
  return `(function(){
const config=${config};
const catalogRoot=document.querySelector('[data-catalog-experience]');
const cartRoot=document.querySelector('[data-public-view-panel="cart"]');
if(!catalogRoot||!cartRoot)return;
const storageKey='nextap.catalog.cart.v1:'+encodeURIComponent(config.businessId);
const lineNode=cartRoot.querySelector('[data-cart-lines]');
const statusNode=cartRoot.querySelector('[data-cart-status]');
const nativeFetch=window.fetch.bind(window);
const payloadResponses=new Map();
window.fetch=function(input,init){const requested=typeof input==='string'?input:input instanceof Request?input.url:String(input);if(requested!==catalogRoot.dataset.catalogUrl)return nativeFetch(input,init);let promise=payloadResponses.get(requested);if(!promise){promise=nativeFetch(input,init).then(function(response){if(!response.ok)throw new Error('catalog_fetch_failed');return response.json()});payloadResponses.set(requested,promise);promise.catch(function(){if(payloadResponses.get(requested)===promise)payloadResponses.delete(requested)})}return promise.then(function(payload){return new Response(JSON.stringify(payload),{status:200,headers:{'content-type':'application/json; charset=utf-8'}})})};
document.documentElement.classList.add('js-enabled');
const previewNode=document.createElement('pre');
previewNode.className='cart-message-preview';
previewNode.hidden=true;
lineNode.after(previewNode);
let currentCatalog=null;
let catalogPromise=null;
let storageAvailable=true;
let expiredCartNotice=false;
let lineIssues=new Map();
function isRecord(value){return !!value&&typeof value==='object'&&!Array.isArray(value)}
function localized(value){if(typeof value==='string')return value;if(isRecord(value))return value[config.language]||value.en||'';return ''}
function normalizeSelections(value){
if(Array.isArray(value))return value.filter(function(selection){return isRecord(selection)&&typeof selection.optionId==='string'&&typeof selection.valueId==='string'}).map(function(selection){return {optionId:selection.optionId,valueId:selection.valueId}}).sort(function(left,right){return left.optionId.localeCompare(right.optionId)});
if(!isRecord(value))return [];
return Object.entries(value).filter(function(pair){return typeof pair[0]==='string'&&typeof pair[1]==='string'}).map(function(pair){return {optionId:pair[0],valueId:pair[1]}}).sort(function(left,right){return left.optionId.localeCompare(right.optionId)});
}
function validLine(line){return isRecord(line)&&typeof line.productId==='string'&&line.productId.length>0&&Array.isArray(line.selections)&&Number.isInteger(line.quantity)&&line.quantity>=1&&line.quantity<=99&&(line.displayPriceMinorUnits===undefined||Number.isSafeInteger(line.displayPriceMinorUnits)&&line.displayPriceMinorUnits>=0)&&line.selections.every(function(selection){return isRecord(selection)&&typeof selection.optionId==='string'&&typeof selection.valueId==='string'})}
function normalizeCartLine(line){return {productId:line.productId,selections:normalizeSelections(line.selections),quantity:line.quantity,...(Number.isSafeInteger(line.displayPriceMinorUnits)?{displayPriceMinorUnits:line.displayPriceMinorUnits}:{})}}
function emptyCart(){const now=Date.now();return {schemaVersion:1,businessId:config.businessId,updatedAt:new Date(now).toISOString(),expiresAt:new Date(now+7*24*60*60*1000).toISOString(),lines:[]}}
function readCart(){
try{const stored=localStorage.getItem(storageKey);if(!stored)return emptyCart();const value=JSON.parse(stored);
if(!isRecord(value)||value.schemaVersion!==1||value.businessId!==config.businessId||!Number.isFinite(Date.parse(value.updatedAt))||!Number.isFinite(Date.parse(value.expiresAt))||!Array.isArray(value.lines)||!value.lines.every(validLine)){localStorage.removeItem(storageKey);return emptyCart()}
if(Date.parse(value.expiresAt)<=Date.now()){localStorage.removeItem(storageKey);expiredCartNotice=true;statusNode.textContent=config.messages.expired;return emptyCart()}
const cart={schemaVersion:1,businessId:config.businessId,updatedAt:value.updatedAt,expiresAt:value.expiresAt,lines:value.lines.map(normalizeCartLine)};
if(JSON.stringify(cart)!==JSON.stringify(value))localStorage.setItem(storageKey,JSON.stringify(cart));
return cart}catch{storageAvailable=false;return emptyCart()}
}
let cart=readCart();
function clearExpiryNotice(){expiredCartNotice=false}
function saveCart(){const now=Date.now();cart={schemaVersion:1,businessId:config.businessId,updatedAt:new Date(now).toISOString(),expiresAt:new Date(now+7*24*60*60*1000).toISOString(),lines:cart.lines};try{localStorage.setItem(storageKey,JSON.stringify(cart));storageAvailable=true}catch{storageAvailable=false}renderCart()}
function findProduct(id){return currentCatalog?.products?.find(function(product){return product.id===id&&product.visible!==false})}
function findOption(product,id){return Array.isArray(product?.options)?product.options.find(function(option){return option.id===id}):undefined}
function optionChoices(option){return Array.isArray(option?.choices)?option.choices:Array.isArray(option?.values)?option.values:[]}
function sameSelections(left,right){return JSON.stringify(left)===JSON.stringify(right)}
function lineKey(line){return line.productId+'|'+JSON.stringify(line.selections)}
function clearPreparedMessage(){previewNode.textContent='';previewNode.hidden=true;const link=cartRoot.querySelector('[data-cart-whatsapp]');link.hidden=true;link.removeAttribute('href')}
function reconcile(){
lineIssues=new Map();let removedHiddenPrice=false;
cart.lines=cart.lines.map(function(line){const key=lineKey(line);const product=findProduct(line.productId);if(!product){lineIssues.set(key,'unavailable');return line}
const valid=line.selections.every(function(selection){const option=findOption(product,selection.optionId);return option&&optionChoices(option).some(function(choice){return choice.id===selection.valueId})});
if(!valid){lineIssues.set(key,'changed');return line}
if(product.priceVisible===true){if(!Number.isSafeInteger(line.displayPriceMinorUnits)||line.displayPriceMinorUnits!==product.priceMinorUnits)lineIssues.set(key,'price_changed');return line}
if(line.displayPriceMinorUnits!==undefined)removedHiddenPrice=true;const {displayPriceMinorUnits,...withoutPrice}=line;return withoutPrice;});
if(removedHiddenPrice){try{localStorage.setItem(storageKey,JSON.stringify(cart));storageAvailable=true}catch{storageAvailable=false}}
}
function renderCart(){
reconcile();lineNode.replaceChildren();
cart.lines.forEach(function(line,index){const product=findProduct(line.productId);const row=document.createElement('article');row.className='cart-line';
const title=document.createElement('h3');title.textContent=product?localized(product.name):line.productId;row.append(title);
if(Number.isSafeInteger(line.displayPriceMinorUnits)){const detail=document.createElement('p');detail.textContent=new Intl.NumberFormat(config.language==='ar'?'ar-EG':'en-EG',{style:'currency',currency:'EGP'}).format(line.displayPriceMinorUnits/100);row.append(detail)}
const issueKind=lineIssues.get(lineKey(line));if(issueKind){const issue=document.createElement('p');issue.setAttribute('role','alert');issue.textContent=issueKind==='unavailable'?config.messages.unavailable:config.messages.changed;row.append(issue)}
const quantityLabel=document.createElement('label');quantityLabel.htmlFor='cart-quantity-'+index;quantityLabel.append(document.createTextNode(config.messages.quantity));const quantity=document.createElement('input');quantity.id=quantityLabel.htmlFor;quantity.type='number';quantity.min='0';quantity.max='99';quantity.step='1';quantity.value=String(line.quantity);quantity.addEventListener('change',function(){const next=Math.floor(Number(quantity.value));if(!Number.isInteger(next)||next<0||next>99){quantity.value=String(line.quantity);return}if(next===0)cart.lines.splice(index,1);else line.quantity=next;clearExpiryNotice();clearPreparedMessage();saveCart()});quantityLabel.append(quantity);row.append(quantityLabel);
if(issueKind==='price_changed'&&product&&product.priceVisible===true&&Number.isSafeInteger(product.priceMinorUnits)){const update=document.createElement('button');update.type='button';update.textContent=config.language==='ar'?'تحديث السعر':'Update price';update.addEventListener('click',function(){line.displayPriceMinorUnits=product.priceMinorUnits;clearExpiryNotice();clearPreparedMessage();saveCart()});row.append(update)}
const remove=document.createElement('button');remove.type='button';remove.textContent=config.messages.remove;remove.addEventListener('click',function(){cart.lines.splice(index,1);clearExpiryNotice();clearPreparedMessage();saveCart()});row.append(remove);lineNode.append(row)});
const unresolved=cart.lines.some(function(line){return lineIssues.has(lineKey(line))});
if(unresolved)clearPreparedMessage();
cartRoot.querySelector('[data-cart-prepare]').disabled=!cart.lines.length||unresolved;
if(expiredCartNotice)statusNode.textContent=config.messages.expired;else if(!storageAvailable)statusNode.textContent=config.messages.storageUnavailable;else if(!cart.lines.length)statusNode.textContent=config.messages.empty;else statusNode.textContent=unresolved?config.messages.changed:'';
document.dispatchEvent(new CustomEvent('nextap:cart-updated',{detail:{businessId:config.businessId,lineCount:cart.lines.reduce(function(sum,line){return sum+line.quantity},0)}}));
}
function loadCatalog(){
if(!catalogPromise){catalogPromise=fetch(catalogRoot.dataset.catalogUrl,{credentials:'omit',cache:'force-cache'}).then(function(response){if(!response.ok)throw new Error('catalog_unavailable');return response.json()}).then(function(value){if(!isRecord(value)||value.schemaVersion!==1||value.businessId!==config.businessId||!Array.isArray(value.products))throw new Error('catalog_invalid');currentCatalog=value;renderCart();return value}).catch(function(){catalogPromise=null;throw new Error('catalog_unavailable')})}return catalogPromise;
}
document.addEventListener('nextap:catalog-add',function(event){
const detail=event.detail;if(!isRecord(detail)||typeof detail.productId!=='string')return;
loadCatalog().then(function(){const product=findProduct(detail.productId);if(!product)return;const quantity=Math.max(1,Math.min(99,Math.floor(Number(detail.quantity)||1)));const selections=normalizeSelections(detail.selectedOptions);
const existing=cart.lines.find(function(line){return line.productId===product.id&&sameSelections(line.selections,selections)});
if(existing){existing.quantity=Math.min(99,existing.quantity+quantity);if(product.priceVisible===true&&Number.isSafeInteger(product.priceMinorUnits))existing.displayPriceMinorUnits=product.priceMinorUnits;else delete existing.displayPriceMinorUnits}else{const line={productId:product.id,selections,quantity};if(product.priceVisible===true&&Number.isSafeInteger(product.priceMinorUnits))line.displayPriceMinorUnits=product.priceMinorUnits;cart.lines.push(line)}clearExpiryNotice();clearPreparedMessage();saveCart()}).catch(function(){if(!expiredCartNotice)statusNode.textContent=config.messages.unavailable});
});
document.addEventListener('nextap:cart-open',function(event){if(event.detail?.businessId!==config.businessId)return;loadCatalog().then(renderCart).catch(function(){if(!expiredCartNotice)statusNode.textContent=config.messages.unavailable})});
function prepareMessage(){
reconcile();renderCart();if(!cart.lines.length||lineIssues.size)return '';
const lines=cart.lines.map(function(line){const product=findProduct(line.productId);if(!product)return '';const name=localized(product.name);const options=line.selections.map(function(selection){const option=findOption(product,selection.optionId);const choice=optionChoices(option).find(function(item){return item.id===selection.valueId});return localized(option?.name)+': '+localized(choice?.label)}).filter(Boolean);return '- '+name+(options.length?' ('+options.join(', ')+')':'')+' x '+line.quantity+(Number.isSafeInteger(line.displayPriceMinorUnits)?' · '+new Intl.NumberFormat(config.language==='ar'?'ar-EG':'en-EG',{style:'currency',currency:'EGP'}).format(line.displayPriceMinorUnits/100):'')}).filter(Boolean);
return lines.length?lines.join('\\n'):'';
}
cartRoot.querySelector('[data-cart-prepare]').addEventListener('click',function(){const message=prepareMessage();if(!message)return;previewNode.textContent=message;previewNode.hidden=false;const link=cartRoot.querySelector('[data-cart-whatsapp]');if(config.whatsappNumber){link.href='https://wa.me/'+config.whatsappNumber+'?text='+encodeURIComponent(message);link.hidden=false;link.textContent=config.messages.continue}else{link.hidden=true;link.removeAttribute('href')}});
})();`;
}
