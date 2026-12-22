import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isTrustedStoreImageUrl,
  normalizeItunesListing,
  normalizeStoreRegion,
  parseGooglePlayHtml,
  parseStoreUrlOrId,
} from './storeListingParser';

test('parseStoreUrlOrId parses Apple App Store URLs, bare IDs, and Google Play URLs', () => {
  assert.deepEqual(
    parseStoreUrlOrId('https://apps.apple.com/us/app/royal-match/id1482155847'),
    { source: 'app_store', storeId: '1482155847', country: 'us' }
  );

  assert.deepEqual(
    parseStoreUrlOrId('https://apps.apple.com/cn/app/id1232780281?l=zh'),
    { source: 'app_store', storeId: '1232780281', country: 'cn' }
  );

  assert.deepEqual(parseStoreUrlOrId('id570060128'), {
    source: 'app_store',
    storeId: '570060128',
  });

  assert.deepEqual(
    parseStoreUrlOrId(
      'https://play.google.com/store/apps/details?id=com.dreamgames.royalmatch&hl=en&gl=US'
    ),
    { source: 'google_play', storeId: 'com.dreamgames.royalmatch', country: 'us' }
  );

  assert.equal(parseStoreUrlOrId('https://evil.example.com/id123456'), null);
  assert.equal(parseStoreUrlOrId('not-a-url'), null);
});

test('normalizeStoreRegion maps common aliases cleanly', () => {
  assert.equal(normalizeStoreRegion('CN'), 'cn');
  assert.equal(normalizeStoreRegion('zh-CN'), 'cn');
  assert.equal(normalizeStoreRegion('jp'), 'jp');
  assert.equal(normalizeStoreRegion('uk'), 'gb');
  assert.equal(normalizeStoreRegion('unknown'), 'us');
});

test('normalizeItunesListing emits real store snapshot with high-res icon and HTTPS screenshots', () => {
  const snap = normalizeItunesListing(
    {
      trackId: 1482155847,
      bundleId: 'com.dreamgames.royalmatch',
      trackName: 'Royal Match',
      artistName: 'Dream Games',
      primaryGenreName: 'Games',
      averageUserRating: 4.68,
      userRatingCount: 1520000,
      version: '25140',
      formattedPrice: 'Free',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Purple/100x100bb.jpg',
      screenshotUrls: [
        'https://is1-ssl.mzstatic.com/image/thumb/Purple/screen1.png',
        'http://insecure.example.com/bad.png',
      ],
      description: 'Welcome to Royal Match!',
    },
    'us'
  );

  assert.equal(snap.source, 'app_store');
  assert.equal(snap.storeId, '1482155847');
  assert.equal(snap.rating, 4.7);
  assert.equal(
    snap.iconUrl,
    'https://is1-ssl.mzstatic.com/image/thumb/Purple/512x512bb.jpg'
  );
  assert.deepEqual(snap.screenshots, [
    'https://is1-ssl.mzstatic.com/image/thumb/Purple/screen1.png',
  ]);
});

test('parseGooglePlayHtml extracts JSON-LD metadata and Play CDN screenshots', () => {
  const sampleHtml = `
    <html>
      <head>
        <script type="application/ld+json">
          {
            "@type": "SoftwareApplication",
            "name": "Royal Match",
            "description": "King Robert needs your help!",
            "applicationCategory": "GAME_PUZZLE",
            "image": "https://play-lh.googleusercontent.com/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=s512",
            "author": { "name": "Dream Games, Ltd." },
            "aggregateRating": { "ratingValue": "4.6", "ratingCount": "2,100,000" }
          }
        </script>
      </head>
      <body>
        <img src="https://play-lh.googleusercontent.com/BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=w526-h296-rw" />
        <img src="https://play-lh.googleusercontent.com/CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC=w526-h296-rw" />
      </body>
    </html>
  `;
  const snap = parseGooglePlayHtml(sampleHtml, 'com.dreamgames.royalmatch', 'us');
  assert.ok(snap);
  assert.equal(snap.trackName, 'Royal Match');
  assert.equal(snap.developer, 'Dream Games, Ltd.');
  assert.equal(snap.rating, 4.6);
  assert.equal(snap.ratingCount, 2100000);
  assert.equal(snap.screenshots.length, 2);
});

test('isTrustedStoreImageUrl strictly allows only Apple, Google Play, and GitHub raw CDNs over HTTPS', () => {
  assert.equal(
    isTrustedStoreImageUrl('https://is1-ssl.mzstatic.com/image/thumb/Purple/392x696bb.png'),
    true
  );
  assert.equal(
    isTrustedStoreImageUrl('https://play-lh.googleusercontent.com/abcdef123456=w1080-h1920-rw'),
    true
  );
  assert.equal(
    isTrustedStoreImageUrl(
      'https://raw.githubusercontent.com/localsend/localsend/main/fastlane/metadata/android/en-US/images/phoneScreenshots/1.png'
    ),
    true
  );
  assert.equal(
    isTrustedStoreImageUrl('https://user-images.githubusercontent.com/12345/preview.png'),
    true
  );
  assert.equal(isTrustedStoreImageUrl('http://raw.githubusercontent.com/a/b/main/1.png'), false);
  assert.equal(isTrustedStoreImageUrl('http://is1-ssl.mzstatic.com/insecure.png'), false);
  assert.equal(isTrustedStoreImageUrl('https://127.0.0.1/secret.png'), false);
  assert.equal(isTrustedStoreImageUrl('https://evil.example.com/a.png'), false);
});
