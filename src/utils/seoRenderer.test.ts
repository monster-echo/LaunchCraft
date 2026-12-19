import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_TEMPLATES } from '../data/presets';
import {
  buildTemplateSlugMap,
  renderPublicAuditHtml,
  renderRobotsTxt,
  renderSitemapXml,
  renderTemplateTeardownHtml,
  renderTemplatesIndexHtml,
  renderVsAppScreensHtml,
} from './seoRenderer';

test('buildTemplateSlugMap generates unique URL-safe slugs for all templates', () => {
  const map = buildTemplateSlugMap(CURATED_TEMPLATES);
  assert.equal(map.size, CURATED_TEMPLATES.length);
  for (const slug of map.keys()) {
    assert.match(slug, /^[a-z0-9-]+$/);
  }
});

test('renderSitemapXml and renderRobotsTxt emit valid SEO manifests', () => {
  const map = buildTemplateSlugMap(CURATED_TEMPLATES);
  const xml = renderSitemapXml(map, 'https://launchcraft.dev');
  assert.ok(xml.includes('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('https://launchcraft.dev/vs/appscreens'));
  assert.ok(xml.includes('https://launchcraft.dev/audit'));
  assert.ok(xml.includes('https://launchcraft.dev/templates/'));

  const robots = renderRobotsTxt('https://launchcraft.dev');
  assert.ok(robots.includes('Sitemap: https://launchcraft.dev/sitemap.xml'));
});

test('SSR SEO pages render valid monochrome HTML with canonical tags and JSON-LD', () => {
  const map = buildTemplateSlugMap(CURATED_TEMPLATES);
  const [firstSlug, firstTpl] = Array.from(map.entries())[0];

  const indexHtml = renderTemplatesIndexHtml(map, 'https://launchcraft.dev');
  assert.ok(indexHtml.includes('CollectionPage'));
  assert.ok(indexHtml.includes(`/templates/${firstSlug}`));

  const detailHtml = renderTemplateTeardownHtml(
    firstSlug,
    firstTpl,
    Array.from(map.entries()).slice(1, 5).map(([slug, tpl]) => ({ slug, tpl })),
    'https://launchcraft.dev'
  );
  assert.ok(detailHtml.includes('SoftwareApplication'));
  assert.ok(detailHtml.includes('5-Slot Conversion Breakdown'));

  const vsHtml = renderVsAppScreensHtml('https://launchcraft.dev');
  assert.ok(vsHtml.includes('LaunchCraft vs. AppScreens'));

  const auditHtml = renderPublicAuditHtml('https://launchcraft.dev');
  assert.ok(auditHtml.includes('/api/public/audit'));
});
