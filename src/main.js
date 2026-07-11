import { Actor, log } from 'apify';
import { PlaywrightCrawler } from 'crawlee';

await Actor.init();

const input = await Actor.getInput() || {};
const { startUrls = [], maxItems = 100, proxyConfig } = input;

const proxyConfiguration = await Actor.createProxyConfiguration(proxyConfig);

let itemCount = 0;

const crawler = new PlaywrightCrawler({
    proxyConfiguration,
    maxConcurrency: 5,
    requestHandlerTimeoutSecs: 60,
    requestHandler: async ({ request, page, log }) => {
        log.info(`Processing ${request.url}...`);

        try { await page.waitForSelector('.listing-item, article, [class*="listing"], [class*="car"]', { timeout: 10000 }); } catch (e) {
            log.warning('Could not find car listings within timeout.');
        }

        const items = await page.$$eval('.listing-item, article, [class*="listing"], [class*="car"]', (cards) => {
            return cards.map(card => {
                const titleEl = card.querySelector('h2, h3, [class*="title"]');
                const linkEl = card.querySelector('a');
                const priceEl = card.querySelector('.price, [class*="price"]');
                const specsEl = card.querySelectorAll('.specs span, .details li, [class*="details"] span');
                
                let specs = [];
                specsEl.forEach(el => specs.push(el.innerText.trim()));
                
                return {
                    url: linkEl ? linkEl.href : location.href,
                    title: titleEl ? titleEl.innerText.trim() : card.innerText.split('\n')[0].trim(),
                    price: priceEl ? priceEl.innerText.trim() : null,
                    specs: specs
                };
            }).filter(c => c.title.length > 0 && c.price);
        });

        const itemsToExtract = [];
        for (const item of items) {
            if (itemCount >= maxItems) break;
            itemsToExtract.push(item);
            itemCount++;
        }

        if (itemsToExtract.length > 0) {
            await Actor.pushData(itemsToExtract);
            log.info(`Pushed ${itemsToExtract.length} cars to dataset.`);
        } else {
            log.warning('No cars found on this page. Check selectors if expected.');
        }
    },
    failedRequestHandler: ({ request, log }) => {
        log.error(`Request ${request.url} failed too many times.`);
    },
});

const initialRequests = [];

if (startUrls && startUrls.length > 0) {
    for (const req of startUrls) {
        initialRequests.push(typeof req === 'string' ? req : req.url);
    }
} else {
    log.warning('No startUrls provided. Please provide an AutoUncle URL.');
}

if (initialRequests.length > 0) {
    await crawler.run(initialRequests);
}

await Actor.exit();
