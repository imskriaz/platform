import ZAI from 'z-ai-web-dev-sdk';

async function main() {
  const zai = await ZAI.create();
  const urls = [
    'https://www.tecnaa.org/',
  ];
  for (const url of urls) {
    try {
      const result = await zai.functions.invoke('web_reader', { url });
      console.log('=== URL:', url, '===');
      const text = (result?.text || result?.content || JSON.stringify(result)).slice(0, 3000);
      console.log(text);
    } catch (e) {
      console.log('FAILED', url, e.message);
    }
  }
}
main().catch(e => { console.error(e); process.exit(1); });
