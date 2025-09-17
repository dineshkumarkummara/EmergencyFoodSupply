// Failsafe loader for Locations page in case app.js initialization is blocked.
(function(){
  if(!document.getElementById('locTable')) return; // not on locations page
  function render(list){
    const tbody = document.querySelector('#locTable tbody');
    if(!tbody) return;
    tbody.innerHTML='';
    if(!Array.isArray(list) || !list.length){
      tbody.innerHTML = '<tr><td colspan="4" class="table-empty">No locations returned.</td></tr>';
      return;
    }
    list.forEach(l => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><div class='fw-semibold'>${l.name}</div><div class='text-muted small'>${l.address}</div></td>
        <td>${l.organization||'Unassigned'}</td>
        <td class='text-muted small'>${typeof l.latitude==='number'?l.latitude.toFixed(4):l.latitude}, ${typeof l.longitude==='number'?l.longitude.toFixed(4):l.longitude}</td>
        <td class='text-end'><a class='btn btn-primary btn-sm' href='/locations/${l.id}'>Open</a></td>`;
      tbody.appendChild(tr);
    });
  }
  async function load(){
    try {
      const r = await fetch('/api/locations');
      if(!r.ok) throw new Error(r.statusText);
      const data = await r.json();
      // If the main loader already populated, skip overwrite
      if(window.EFApp && window.EFApp.locationsCache && window.EFApp.locationsCache.length) return;
      render(data);
    } catch(e){
      const tbody = document.querySelector('#locTable tbody');
      if(tbody) tbody.innerHTML = `<tr><td colspan='4' class='text-danger'>Fallback loader failed: ${e.message}</td></tr>`;
      console.error('[Locations Fallback] error', e);
    }
  }
  // Delay to allow primary script first chance
  setTimeout(load, 400);
})();