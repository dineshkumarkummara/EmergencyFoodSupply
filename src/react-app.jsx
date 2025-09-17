// React Operations Hub (compiled by Babel build step)
import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';

async function api(url, { method='GET', body, token }={}){
  const init = { method, headers: { 'Content-Type': 'application/json' } };
  if(body) init.body = JSON.stringify(body);
  if(token) init.headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, init);
  if(!res.ok) throw new Error(await res.text()||'Request failed');
  return res.json();
}

function useAuth(){
  const [user,setUser] = useState(()=>JSON.parse(localStorage.getItem('user')||'null'));
  const [token,setToken]=useState(()=>localStorage.getItem('jwt'));
  const login=(u,t)=>{localStorage.setItem('user',JSON.stringify(u));localStorage.setItem('jwt',t);setUser(u);setToken(t);};
  const logout=()=>{localStorage.removeItem('user');localStorage.removeItem('jwt');setUser(null);setToken(null);};
  return { user, token, login, logout };
}

function Login({ auth }){
  const [username,setUsername]=useState('');
  const [password,setPassword]=useState('');
  const [err,setErr]=useState('');
  const submit=async e=>{e.preventDefault();setErr('');try{const d=await api('/api/auth/login',{method:'POST',body:{username,password}});auth.login(d.user,d.token);setUsername('');setPassword('');}catch{setErr('Login failed');}};
  if(auth.user) return <div className="alert alert-primary d-flex justify-content-between align-items-center"> <div>Signed in as <strong>{auth.user.username}</strong> <span className="badge bg-light text-dark ms-2">{auth.user.role}</span></div><button className="btn btn-sm btn-outline-light" onClick={auth.logout}>Logout</button></div>;
  return <form onSubmit={submit} className="card p-3 shadow-sm mb-3"><h5 className="mb-2">Team Login</h5><div className="row g-2"><div className="col-md-4"><input className="form-control" placeholder="Username" value={username} onChange={e=>setUsername(e.target.value)}/></div><div className="col-md-4"><input className="form-control" type="password" placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)}/></div><div className="col-md-2 d-grid"><button className="btn btn-primary" type="submit">Login</button></div></div>{err && <div className="text-danger small mt-2">{err}</div>}</form>;
}

function Locations({ auth, onOpen }){
  const [list,setList]=useState([]);
  const load=async()=>{setList(await api('/api/locations'));};
  useEffect(()=>{load();},[]);
  const canAdd = auth.user?.role==='Admin';
  const create=async()=>{const name=prompt('Name?');if(!name) return;await api('/api/locations',{method:'POST',body:{name,address:'TBD',latitude:0,longitude:0,organization:'Org'},token:auth.token});load();};
  return <div className="card p-3 shadow-sm mb-3"><div className="d-flex justify-content-between mb-2"><h5 className="mb-0">Locations</h5>{canAdd && <button className="btn btn-sm btn-success" onClick={create}>Add</button>}</div><div className="table-responsive"><table className="table table-sm table-hover"><thead><tr><th>Name</th><th>Org</th><th></th></tr></thead><tbody>{list.map(l=> <tr key={l.id}><td>{l.name}</td><td>{l.organization}</td><td className="text-end"><button className="btn btn-outline-primary btn-sm" onClick={()=>onOpen(l.id)}>Open</button></td></tr>)}{!list.length && <tr><td colSpan={3} className="text-center text-muted">Loading…</td></tr>}</tbody></table></div></div>;
}

function Location({ id, auth, onBack }){
  const [loc,setLoc]=useState(null);
  const load=async()=>{setLoc(await api(`/api/locations/${id}`));};
  useEffect(()=>{load();},[id]);
  const manage = auth.user && (auth.user.role==='Admin'||auth.user.role==='Volunteer');
  const addItem=async()=>{const food=prompt('Food?');const qty=parseInt(prompt('Qty?')||'0',10);await api('/api/inventory',{method:'POST',body:{locationId:id,foodType:food,quantity:qty},token:auth.token});load();};
  if(!loc) return <div className="card p-3">Loading…</div>;
  return <div className="card p-3">
    <div className="d-flex justify-content-between mb-2"><h5 className="mb-0">{loc.name}</h5><button className="btn btn-sm btn-outline-secondary" onClick={onBack}>Back</button></div>
    {manage && <button className="btn btn-sm btn-primary mb-2" onClick={addItem}>Add Item</button>}
    <table className="table table-sm">
      <thead><tr><th>Food</th><th>Qty</th></tr></thead>
      <tbody>{loc.inventory.map(i=> <tr key={i.id}><td>{i.foodType}</td><td>{i.quantity}</td></tr>)}</tbody>
    </table>
  </div>;
}

function AppRoot(){
  const auth=useAuth();
  const [openId,setOpenId]=useState(null);
  return <div className="container py-3"><Login auth={auth}/>{openId? <Location id={openId} auth={auth} onBack={()=>setOpenId(null)}/> : <Locations auth={auth} onOpen={setOpenId}/>} </div>;
}

createRoot(document.getElementById('root')).render(<AppRoot/>);
