(()=>{for(const name of ['localStorage','sessionStorage']){try{window[name].getItem('__storm_check');continue}catch{}let storage;try{storage=parent[name];storage.getItem('__storm_check')}catch{const data=new Map();storage={getItem:k=>data.has(String(k))?data.get(String(k)):null,setItem:(k,v)=>data.set(String(k),String(v)),removeItem:k=>data.delete(String(k)),clear:()=>data.clear(),key:i=>[...data.keys()][i]??null,get length(){return data.size}}}try{Object.defineProperty(window,name,{value:storage,configurable:true})}catch{}}})();
// TMDB is now called by the server (/api/tmdb). Set TMDB_TOKEN on the server; nothing secret lives in the browser.
window.POTATOLAND_KEYS = {TMDB:"",MANGADEX:""};

window.MH_STAGE = true; // the front page is js/stage.js
