import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../', import.meta.url);
const target = new URL('../../public/sobre-nos/_astro/Progress.astro_astro_type_script_index_0_lang.DYfP3eiQ.js', import.meta.url);
const htmlTarget = new URL('../../public/sobre-nos/index.html', import.meta.url);
const now = Date.now();
const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
const absolute = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo'
});

function relative(iso) {
  let seconds = (new Date(iso).getTime() - now) / 1000;
  for (const [unit, size] of [['second', 60], ['minute', 60], ['hour', 24], ['day', 30], ['month', 12]]) {
    if (Math.abs(seconds) < size) return rtf.format(Math.round(seconds), unit);
    seconds /= size;
  }
  return rtf.format(Math.round(seconds), 'year');
}

function section(markdown, name) {
  return markdown.split(/^## /m).find(part => part.startsWith(name)) ?? '';
}

function rows(markdown) {
  return markdown.split('\n')
    .filter(line => line.startsWith('|') && !/^\|\s*-/.test(line))
    .slice(1)
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim().replace(/`/g, '')));
}

function cleanItem(text) {
  return text
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .trim();
}

function bullets(markdown) {
  const items = [];
  for (const line of markdown.split('\n')) {
    if (line.startsWith('- ')) items.push(line.slice(2).trim());
    else if (items.length && /^\s+\S/.test(line)) items[items.length - 1] += ` ${line.trim()}`;
  }
  return items;
}

function parseStages(markdown) {
  const labels = { done: 'Feito', doing: 'Em andamento', todo: 'Na fila', spec: 'Em spec', blocked: 'Bloqueado' };
  const done = rows(section(markdown, 'Feito')).map(([, item]) => ({ item: cleanItem(item), status: 'done', label: labels.done }));
  const doing = bullets(section(markdown, 'Em execução')).map(item => ({ item: cleanItem(item), status: 'doing', label: labels.doing }));
  const queue = rows(section(markdown, 'Fila')).map(([, item, statusText = 'todo']) => {
    const first = statusText.split(/\s/)[0];
    const status = first in labels ? first : 'todo';
    return { item: cleanItem(item), status, label: labels[status] };
  });
  return [...done, ...doing, ...queue].filter(row => row.item && row.item !== 'Item');
}

function commits() {
  const format = '%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1e';
  const raw = execFileSync('git', ['log', '-8', `--format=${format}`], { cwd: fileURLToPath(root), encoding: 'utf8' });
  return raw.split('\x1e').filter(record => record.includes('\x1f')).map(record => {
    const [sha, short, login, date, subject] = record.trim().split('\x1f');
    const match = subject.match(/^(\w+):\s*(.*)$/);
    return {
      msg: match ? match[2] : subject,
      type: match ? match[1] : 'commit',
      sha: short.slice(0, 7),
      date,
      when: absolute.format(new Date(date)),
      url: `https://github.com/TheHackBrasil/foundry/commit/${sha}`,
      login,
      avatar: ''
    };
  });
}

const backlog = readFileSync(new URL('BACKLOG.md', root), 'utf8');
const stages = parseStages(backlog);
const read = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo'
}).format(new Date(now));
const snapshot = {
  stages,
  done: stages.filter(row => row.status === 'done').length,
  total: stages.length,
  commits: commits(),
  read
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character]));
}

function commitHtml(commit) {
  const avatar = commit.avatar
    ? `<img src="${escapeHtml(commit.avatar)}&s=40" alt="" width="20" height="20">`
    : '<span class="gh-ava"></span>';
  return `<li><a href="${escapeHtml(commit.url)}" target="_blank" rel="noopener noreferrer">${avatar}<span class="gh-cmsg"><b>${escapeHtml(commit.type)}:</b> ${escapeHtml(commit.msg)}</span><span class="gh-cmeta">${escapeHtml(commit.login)} · <time datetime="${escapeHtml(commit.date)}">${escapeHtml(commit.when)}</time></span><code>${escapeHtml(commit.sha)}</code></a></li>`;
}

function stageHtml(stage) {
  return `<li class="gh-card st-${stage.status}"><span class="gh-dot"></span>${escapeHtml(stage.item)}</li>`;
}

function replaceOnce(html, pattern, replacement, label) {
  if (!pattern.test(html)) throw new Error(`trecho dinâmico não encontrado: ${label}`);
  return html.replace(pattern, () => replacement);
}

function renderStaticHtml(html, data) {
  const order = ['done', 'doing', 'spec', 'todo', 'blocked'];
  const columnLabels = {
    done: 'Feito',
    doing: 'Em andamento',
    spec: 'Em spec',
    todo: 'Na fila',
    blocked: 'Bloqueado'
  };
  const head = data.commits[0];
  if (!head) throw new Error('snapshot sem commits');

  html = replaceOnce(
    html,
    /<img data-head-ava[^>]*>|<span class="gh-ava" data-head-ava><\/span>/,
    '<span class="gh-ava" data-head-ava></span>',
    'avatar do commit principal'
  );
  html = replaceOnce(
    html,
    /<b data-head-login>[\s\S]*?<\/b>/,
    `<b data-head-login>${escapeHtml(head.login)}</b>`,
    'autor do commit principal'
  );
  html = replaceOnce(
    html,
    /<span class="gh-hmsg" data-head-msg>[\s\S]*?<\/span>/,
    `<span class="gh-hmsg" data-head-msg><b>${escapeHtml(head.type)}:</b> ${escapeHtml(head.msg)}</span>`,
    'mensagem do commit principal'
  );
  html = replaceOnce(
    html,
    /<span class="gh-hmeta" data-head-meta>[\s\S]*?<\/span>/,
    `<span class="gh-hmeta" data-head-meta><code>${escapeHtml(head.sha)}</code> · <time datetime="${escapeHtml(head.date)}">${escapeHtml(head.when)}</time></span>`,
    'metadados do commit principal'
  );
  html = replaceOnce(
    html,
    /<ol class="gh-commits" data-commits>[\s\S]*?<\/ol>/,
    `<ol class="gh-commits" data-commits>${data.commits.map(commitHtml).join('')}</ol>`,
    'lista de commits'
  );

  for (const status of order) {
    const rows = data.stages.filter(stage => stage.status === status);
    const pattern = new RegExp(`<div class="gh-col st-${status}" data-col="${status}"><p class="gh-colhead"><span class="gh-dot"></span>([^<]*)<span class="gh-colcount">[\\s\\S]*?</span></p><ol>[\\s\\S]*?</ol></div>`);
    html = replaceOnce(
      html,
      pattern,
      `<div class="gh-col st-${status}" data-col="${status}"><p class="gh-colhead"><span class="gh-dot"></span>${columnLabels[status]}<span class="gh-colcount">${rows.length}</span></p><ol>${rows.map(stageHtml).join('')}</ol></div>`,
      `coluna ${status}`
    );
  }

  html = replaceOnce(html, /<b data-done>[\s\S]*?<\/b>/, `<b data-done>${data.done}</b>`, 'total feito');
  html = replaceOnce(html, /<span data-total>[\s\S]*?<\/span>/, `<span data-total>${data.total}</span>`, 'total de etapas');
  html = replaceOnce(html, /<i data-bar style="--v:[^"]+"><\/i>/, `<i data-bar style="--v:${data.done / Math.max(1, data.total)}"></i>`, 'barra de progresso');
  html = replaceOnce(html, /<p class="gh-sync" data-sync>[\s\S]*?<\/p>/, `<p class="gh-sync" data-sync>Snapshot do repositório em ${escapeHtml(data.read)}</p>`, 'carimbo do snapshot');
  return html;
}

const source = `const snapshot=${JSON.stringify(snapshot)};
const order=['done','doing','spec','todo','blocked'];
const escapeHtml=value=>value.replace(/[&<>\\"]/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','\\"':'&quot;'}[character]));
const commitHtml=commit=>'<li><a href="'+escapeHtml(commit.url)+'" target="_blank" rel="noopener noreferrer">'+(commit.avatar?'<img src="'+escapeHtml(commit.avatar)+'&s=40" alt="" width="20" height="20">':'<span class="gh-ava"></span>')+'<span class="gh-cmsg"><b>'+escapeHtml(commit.type)+':</b> '+escapeHtml(commit.msg)+'</span><span class="gh-cmeta">'+escapeHtml(commit.login)+' · <time datetime="'+escapeHtml(commit.date)+'">'+commit.when+'</time></span><code>'+commit.sha+'</code></a></li>';
const stageHtml=stage=>'<li class="gh-card st-'+stage.status+'"><span class="gh-dot"></span>'+escapeHtml(stage.item)+'</li>';
function render(root,data){
  const query=selector=>root.querySelector(selector);
  const write=(selector,html)=>{const node=query(selector);if(node)node.innerHTML=html};
  const head=data.commits[0];
  if(head){
    write('[data-head-msg]','<b>'+escapeHtml(head.type)+':</b> '+escapeHtml(head.msg));
    write('[data-head-meta]','<code>'+head.sha+'</code> · <time datetime="'+escapeHtml(head.date)+'">'+head.when+'</time>');
    write('[data-head-login]',escapeHtml(head.login));
    const avatar=query('[data-head-ava]');
    if(avatar){
      if(head.avatar)avatar.src=head.avatar+'&s=40';
      else avatar.outerHTML='<span class="gh-ava" data-head-ava></span>';
    }
  }
  write('[data-commits]',data.commits.map(commitHtml).join(''));
  for(const status of order){
    const rows=data.stages.filter(stage=>stage.status===status);
    write('[data-col="'+status+'"] ol',rows.map(stageHtml).join(''));
    write('[data-col="'+status+'"] .gh-colcount',String(rows.length));
  }
  write('[data-done]',String(data.done));
  write('[data-total]',String(data.total));
  query('[data-bar]')?.style.setProperty('--v',String(data.done/Math.max(1,data.total)));
  write('[data-sync]','Snapshot do repositório em '+escapeHtml(data.read));
}
const root=document.querySelector('[data-gh]');
if(root){
  root.classList.add('gh-js');
  const tabs=[...root.querySelectorAll('[role=tab]')];
  const activate=selected=>tabs.forEach(tab=>{
    const active=tab===selected;
    tab.setAttribute('aria-selected',String(active));
    tab.tabIndex=active?0:-1;
    root.querySelector('#'+tab.getAttribute('aria-controls'))?.classList.toggle('on',active);
  });
  tabs.forEach((tab,index)=>{
    tab.addEventListener('click',()=>activate(tab));
    tab.addEventListener('keydown',event=>{
      const direction=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
      if(!direction)return;
      const next=tabs[(index+direction+tabs.length)%tabs.length];
      next.focus();
      activate(next);
    });
  });
  render(document.body,snapshot);
}
`;

writeFileSync(target, source);
writeFileSync(htmlTarget, renderStaticHtml(readFileSync(htmlTarget, 'utf8'), snapshot));
console.log(`snapshot: ${snapshot.commits[0]?.sha} · ${snapshot.done}/${snapshot.total} · ${read} -> ${fileURLToPath(target)} e ${fileURLToPath(htmlTarget)}`);
