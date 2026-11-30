'use strict';
(() => {
 const stock=document.querySelector('.rail > a[href="/stocks"]');
 if(stock){
  const group=document.createElement('div');group.className='rail-group';
  const toggle=document.createElement('button');toggle.type='button';toggle.className='rail-link rail-group-toggle';toggle.setAttribute('aria-label','Stocks');toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','stocks-submenu');
  toggle.append(...stock.cloneNode(true).childNodes);
  const chevron=document.createElement('span');chevron.className='nav-chevron';chevron.setAttribute('aria-hidden','true');chevron.textContent='▾';toggle.append(chevron);
  const submenu=document.createElement('div');submenu.id='stocks-submenu';submenu.className='rail-submenu';submenu.setAttribute('aria-label','Stocks pages');submenu.hidden=true;
  stock.replaceWith(group);group.append(toggle,submenu);
  const cdr=stock.cloneNode(true);cdr.href='/cdr-market-watch';cdr.setAttribute('aria-label','CDR Market Watch');cdr.querySelector('.nav-label').textContent='CDR Market Watch';
  stock.setAttribute('aria-label','Stock Watchlist');stock.querySelector('.nav-label').textContent='Stock Watchlist';
  for(const link of [stock,cdr]){const active=location.pathname.replace(/\/$/,'')===new URL(link.href).pathname;link.classList.toggle('selected',active);if(active){link.setAttribute('aria-current','page');toggle.classList.add('selected');}else link.removeAttribute('aria-current');submenu.append(link);}
 }
 const groups=[...document.querySelectorAll('.rail-group')].map(group=>{
  const toggle=group.querySelector('.rail-group-toggle'),submenu=group.querySelector('.rail-submenu');
  const links=[...submenu.querySelectorAll('a')];
  return {group,toggle,links,setOpen(open){toggle.setAttribute('aria-expanded',String(open));submenu.hidden=!open;}};
 });
 for(const item of groups){const {group,toggle,links,setOpen}=item;
  const open=()=>{for(const other of groups)if(other!==item)other.setOpen(false);setOpen(true);};
  toggle.addEventListener('click',()=>toggle.getAttribute('aria-expanded')==='true'?setOpen(false):open());
  toggle.addEventListener('keydown',event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();open();(event.key==='ArrowDown'?links[0]:links[links.length-1]).focus();}});
  document.addEventListener('click',event=>{if(!group.contains(event.target))setOpen(false);});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){setOpen(false);toggle.focus();}});
 }
})();
