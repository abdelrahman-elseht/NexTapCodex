// Prototype preloader markup (the letter-roll intro), verbatim from the owner prototype.
// Shared by the bound profile body and the raw comparison page. Excludes the page sections and CSS/JS.

export const sitePreloaderMarkup = String.raw`
<div id="preloader">
    <p>
        <span class="pl-col pl-letter" style="--i:0"><span class="pl-lift"><span class="pl-rows"><i></i><i>w</i><i></i></span></span></span>
        <span class="pl-col pl-letter" style="--i:1"><span class="pl-lift"><span class="pl-rows"><i></i><i>e</i><i></i></span></span></span>
        <span class="pl-col pl-hundreds" style="--i:2"><span class="pl-lift"><span class="pl-rows"><i>0</i><i>1</i><i>l</i><i></i></span></span></span>
        <span class="pl-col pl-tens" style="--i:3"><span class="pl-lift"><span class="pl-rows"><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>c</i><i></i></span></span></span>
        <span class="pl-col pl-ones" style="--i:4"><span class="pl-lift"><span class="pl-rows"><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>o</i><i></i></span></span></span>
        <span class="pl-col pl-letter" style="--i:5"><span class="pl-lift"><span class="pl-rows"><i></i><i>m</i><i></i></span></span></span>
        <span class="pl-col pl-letter" style="--i:6"><span class="pl-lift"><span class="pl-rows"><i></i><i>e</i><i></i></span></span></span>
    </p>
    <span class="pl-rule"></span>
</div>

`;

/** The bound page starts hidden; preloader-gate.js shows it only when the intro should play. */
export const sitePreloaderGatedMarkup = sitePreloaderMarkup.replace('<div id="preloader">', '<div id="preloader" hidden>');
