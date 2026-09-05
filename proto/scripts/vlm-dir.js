const ZAI = require('z-ai-web-dev-sdk').default;
const fs = require('fs');

async function main() {
  const zai = await ZAI.create();
  const shots = ['dir-grid', 'dir-list', 'dir-map', 'dir-filtered', 'dir-popover'];
  for (const name of shots) {
    const b64 = fs.readFileSync(`scripts/shots16/${name}.png`).toString('base64');
    const res = await zai.chat.completions.create({
      messages: [
        { role: 'user', content: [
          { type: 'text', text: 'You are a strict UI/UX reviewer for a corporate alumni platform (corporate navy theme, WCAG AA). Review this Alumni Directory screenshot. Check: (1) layout polish & alignment, (2) any overflow/clipped content, (3) visual hierarchy, (4) consistency of cards/rows, (5) does anything look broken or unpolished? Answer in under 120 words, ending with VERDICT: ACCEPT or VERDICT: FIX with reasons.' },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } },
        ] },
      ],
    });
    console.log(`\n=== ${name} ===\n` + res.choices[0].message.content);
  }
}
main().catch(e => { console.error('ERR', e.message); process.exit(1); });
