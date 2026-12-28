// Põe no index.html a versão (hash do conteúdo) de admin.css, reliability.js, admin.js, estoque.js e avisos.js,
// para o navegador baixar o arquivo novo assim que ele muda. Rodar antes de publicar: node tools/versao.cjs
const fs=require('fs'),path=require('path'),crypto=require('crypto');const root=path.join(__dirname,'..');
// Política de segurança da página (o GitHub Pages não deixa mandar cabeçalhos): só roda script do próprio site,
// do CDN das bibliotecas e os scripts embutidos do index.html, identificados pelo hash. Mudou um script embutido? Rode de novo.
function csp(html){
 const hashes=[...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m=>`'sha256-${crypto.createHash('sha256').update(m[1],'utf8').digest('base64')}'`);
 const op=fs.readFileSync(path.join(root,'operation.js'),'utf8').match(/supabaseUrl:\s*'([^']+)'/),db=op?new URL(op[1]).host:'';
 const sb=['https://*.supabase.co',...(db&&!db.endsWith('.supabase.co')?[`https://${db}`]:[])],ws=['wss://*.supabase.co',...(db&&!db.endsWith('.supabase.co')?[`wss://${db}`]:[])];
 return [`default-src 'self'`,`script-src 'self' https://cdn.jsdelivr.net ${hashes.join(' ')}`,`style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,`font-src 'self' https://fonts.gstatic.com data:`,
  `img-src 'self' data: blob: ${sb.join(' ')}`,`media-src 'self' blob: ${sb.join(' ')}`,`connect-src 'self' ${sb.join(' ')} ${ws.join(' ')} https://cdn.jsdelivr.net`,`worker-src 'self'`,`manifest-src 'self'`,
  `frame-src 'self' blob: ${sb.join(' ')}`,`object-src 'none'`,`base-uri 'self'`,`form-action 'self'`].join('; ')}
let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
for(const f of ['operation.js','admin.css','reliability.js','admin.js','estoque.js','avisos.js']){const v=crypto.createHash('sha1').update(fs.readFileSync(path.join(root,f))).digest('hex').slice(0,10);
 html=html.replace(new RegExp(`(href|src)="${f.replace('.','\\.')}(\\?v=[0-9a-f]+)?"`),`$1="${f}?v=${v}"`)}
html=html.replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/,`<meta http-equiv="Content-Security-Policy" content="${csp(html)}">`);
{const op=fs.readFileSync(path.join(root,'operation.js'),'utf8').match(/supabaseUrl:\s*'([^']+)'/);if(op)html=html.replace(/(<link id="db-conn" rel="preconnect" href=")[^"]*/,`$1${new URL(op[1]).origin}`)}
fs.writeFileSync(path.join(root,'index.html'),html);console.log('versões e política de segurança atualizadas');
