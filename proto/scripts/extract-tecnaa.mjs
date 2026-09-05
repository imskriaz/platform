import fs from 'fs';

const files = ['tecnaa-home.json', 'tecnaa-leader.json', 'tecnaa-dir.json', 'tecnaa-results.json', 'tecnaa-gov.json', 'tecnaa-contact.json'];

function strip(html) {
  return (html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#\d+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

for (const f of files) {
  try {
    const j = JSON.parse(fs.readFileSync(`/home/z/my-project/scripts/${f}`, 'utf8'));
    const d = j?.data || {};
    console.log('\n\n##########', f, '##########');
    console.log('TITLE:', d.title);
    console.log('DESC:', d.description);
    // look for main content keys
    const keys = Object.keys(d);
    console.log('KEYS:', keys.join(', '));
    const content = d.content || d.html || d.body || d.markdown || '';
    const text = strip(content).slice(0, 6000);
    console.log('CONTENT (first 6000 chars):');
    console.log(text || '(no content field)');
    if (d.text) console.log('TEXT:', strip(d.text).slice(0, 4000));
  } catch (e) {
    console.log(f, 'ERR', e.message);
  }
}
