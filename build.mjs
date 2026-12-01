import fs from 'fs';
const order = ['core','storage','sync','audio','chart','yt','ui','pages','live','main'];
const js = order.map(f => fs.readFileSync(`build/js/${f}.js`,'utf8').replace(/^"use strict";\s*/,'')).join('\n').replace(/<\/script/gi,'<\\/script');
const t = fs.readFileSync('src/index.template.html','utf8');
const css = fs.readFileSync('src/styles.css','utf8');
fs.writeFileSync('build/index.html', t.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => '{\n' + js + '\n}'));
fs.mkdirSync('dist',{recursive:true}); fs.copyFileSync('build/index.html','dist/index.html');
console.log('built', fs.statSync('build/index.html').size, 'bytes');
