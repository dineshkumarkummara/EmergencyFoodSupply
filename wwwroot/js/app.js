// Emergency Food Supply UI orchestration
(function(){
  const state = {
    token: localStorage.getItem('jwt'),
    user: JSON.parse(localStorage.getItem('user') || 'null'),
    hub: null,
    currentLocation: null,
    currentLocationData: null,
    locationsCache: []
  };

  const selectors = {
    navUser: () => document.getElementById('navUser'),
    navLogin: () => document.getElementById('navLogin'),
    navRegister: () => document.getElementById('navRegister'),
    currentUser: () => document.getElementById('currentUser'),
    currentRole: () => document.getElementById('currentRole'),
    navAuthStatus: () => document.getElementById('navAuthStatus')
  };

  document.addEventListener('DOMContentLoaded', init);

  function init(){
    updateNav();
    setActiveNav();
    ensureHub();
    window.addEventListener('storage', syncAuthAcrossTabs);
  }

  function syncAuthAcrossTabs(evt){
    if(evt.key === 'jwt' || evt.key === 'user'){
      state.token = localStorage.getItem('jwt');
      state.user = JSON.parse(localStorage.getItem('user') || 'null');
      updateNav();
      ensureHub();
    }
  }

  function logout(){
    localStorage.removeItem('jwt');
    localStorage.removeItem('user');
    state.token = null;
    state.user = null;
    updateNav();
    if(state.hub){
      state.hub.stop();
      state.hub = null;
    }
    window.location = '/';
  }

  async function ensureHub(){
    if(state.hub || !state.token) return;
    try {
      state.hub = new signalR.HubConnectionBuilder()
        .withUrl('/hubs/inventory', { accessTokenFactory: () => state.token })
        .withAutomaticReconnect()
        .build();
      state.hub.on('inventoryUpdated', handleRealtimeEvent);
      await state.hub.start();
    } catch (err) {
      console.warn('SignalR connection failed', err);
      state.hub = null;
    }
  }

  async function joinLocationGroup(id){
    if(!state.hub) return;
    try {
      await state.hub.invoke('JoinLocationGroup', id);
    } catch (err) {
      console.warn('Unable to join SignalR group', err);
    }
  }

  function handleRealtimeEvent(payload){
    appendRealtimeEvent('rtEvents', payload);
    appendRealtimeEvent('homeRt', payload);
    if(payload?.action === 'update' && payload.item){
      updateQuantityCell(payload.item.id, payload.item.quantity);
    }
    if(payload?.action === 'distribution'){
      updateQuantityCell(payload.itemId, payload.newQty);
    }
  }

  function appendRealtimeEvent(listId, payload){
    const list = document.getElementById(listId);
    if(!list) return;
    const li = document.createElement('li');
    li.textContent = `${new Date().toLocaleTimeString()} - ${describeEvent(payload)}`;
    list.prepend(li);
    while(list.children.length > 20){
      list.removeChild(list.lastChild);
    }
  }

  function describeEvent(payload){
    if(!payload || !payload.action) return 'Inventory update';
    switch(payload.action){
      case 'create': return `Added ${payload.item?.foodType || 'item'} (qty ${payload.item?.quantity || 0})`;
      case 'update': return `Adjusted ${payload.item?.foodType || 'item'} to ${payload.item?.quantity || 0}`;
      case 'delete': return 'Inventory item removed';
      case 'distribution': return `Distribution posted for item ${payload.itemId}`;
      default: return 'Inventory update';
    }
  }

  function updateQuantityCell(id, quantity){
    const el = document.getElementById(`qty-${id}`);
    if(el) el.textContent = quantity;
  }

  async function apiFetch(url, options = {}){
    const headers = options.headers || (options.headers = {});
    if(state.token) headers.Authorization = `Bearer ${state.token}`;
    const response = await fetch(url, options);
    if(response.status === 401){
      if(state.token) logout();
      throw new Error('Unauthorized');
    }
    return response;
  }

  function updateNav(){
    const { navUser, navLogin, navRegister, currentUser, currentRole, navAuthStatus } = selectors;
    const userChip = navUser();
    const loginBtn = navLogin();
    const registerBtn = navRegister();
    const status = navAuthStatus();
    if(!userChip || !loginBtn || !registerBtn) return;

    if(state.user){
      userChip.classList.remove('d-none');
      loginBtn.classList.add('d-none');
      registerBtn.classList.add('d-none');
      currentUser().textContent = state.user.username;
      currentRole().textContent = state.user.role;
      if(status) status.textContent = 'Signed in';
    } else {
      userChip.classList.add('d-none');
      loginBtn.classList.remove('d-none');
      registerBtn.classList.remove('d-none');
      if(status) status.textContent = 'Guest user';
    }
  }

  function setActiveNav(){
    const path = window.location.pathname.toLowerCase();
    let route = 'home';
    if(path.startsWith('/locations')) route = 'locations';
    else if(path.startsWith('/search')) route = 'search';
    else if(path.startsWith('/app')) route = 'app';
    document.querySelectorAll('[data-route]').forEach(link => {
      if(link.dataset.route === route) link.classList.add('active');
      else link.classList.remove('active');
    });
  }

  // ----------------------------------------------------------------------
  // Locations list
  // ----------------------------------------------------------------------
  async function loadLocations(){
    const tbody = document.querySelector('#locTable tbody');
    if(tbody) tbody.innerHTML = '<tr><td colspan="4" class="table-empty">Loading...</td></tr>';
    try {
      const response = await fetch('/api/locations', { headers: { 'Accept': 'application/json' }});
      if(!response.ok) throw new Error('HTTP ' + response.status);
      const locations = await response.json();
      if(!Array.isArray(locations)) throw new Error('Unexpected payload');
      state.locationsCache = locations;
      updateLocationStats(locations);
      populateOrganizationFilter(locations);
      renderLocationTable(filterLocations(locations));
      const createBtn = document.getElementById('btnNewLoc');
      if(createBtn) createBtn.classList.toggle('d-none', !(state.user?.role === 'Admin'));
    } catch(err){
      console.error('[EF] Load locations failed', err);
      showLocationsError('Failed to load locations. Check console/network.');
    }
  }

  function filterLocations(list){
    const nameFilter = (document.getElementById('locFilterName')?.value || '').trim().toLowerCase();
    const orgFilter = document.getElementById('locFilterOrg')?.value || 'all';
    const sortKey = document.getElementById('locSort')?.value || 'name';
    let filtered = list.slice();
    if(nameFilter){
      filtered = filtered.filter(loc => `${loc.name} ${loc.address}`.toLowerCase().includes(nameFilter));
    }
    if(orgFilter && orgFilter !== 'all'){
      filtered = filtered.filter(loc => ((loc.organization || '').trim().toLowerCase()) === orgFilter);
    }
    filtered.sort((a, b) => {
      if(sortKey === 'organization') return (a.organization || '').localeCompare(b.organization || '');
      return a.name.localeCompare(b.name);
    });
    return filtered;
  }

  function applyLocationFilters(){
    try { renderLocationTable(filterLocations(state.locationsCache)); }
    catch(err){ console.warn('applyLocationFilters failed', err); }
  }

  function showLocationsError(message){
    const tbody = document.querySelector('#locTable tbody');
    if(tbody){
      tbody.innerHTML = `<tr><td colspan="4" class="table-empty text-danger">${message}</td></tr>`;
    }
    assignIfExists('locTotal', '-');
    assignIfExists('locOrgs', '-');
  }

  function renderLocationTable(list){
    const tbody = document.querySelector('#locTable tbody');
    if(!tbody) return;
    tbody.innerHTML = '';
    if(!list.length){
      const row = document.createElement('tr');
      row.innerHTML = '<td colspan="4" class="table-empty">No locations match your filters.</td>';
      tbody.appendChild(row);
      return;
    }
    list.forEach(loc => {
      const tr = document.createElement('tr');
      const latDisplay = typeof loc.latitude === 'number' ? loc.latitude.toFixed(4) : (loc.latitude ?? '');
      const lngDisplay = typeof loc.longitude === 'number' ? loc.longitude.toFixed(4) : (loc.longitude ?? '');
      const isAdmin = state.user?.role === 'Admin';
      const actions = [];
      if(isAdmin){
        actions.push(`<button class='btn btn-outline-secondary btn-sm me-1' type='button' onclick='EFApp.beginEditLocation(${loc.id})'>Edit</button>`);
        actions.push(`<button class='btn btn-danger btn-sm me-1' type='button' onclick='EFApp.removeLocation(${loc.id})'>Delete</button>`);
      }
      actions.push(`<a class='btn btn-primary btn-sm' href='/locations/${loc.id}'>Open</a>`);
      tr.innerHTML = `
        <td>
          <div class="fw-semibold">${loc.name}</div>
          <div class="text-muted small">${loc.address}</div>
        </td>
        <td>${loc.organization || 'Unassigned'}</td>
        <td class="text-muted small">${latDisplay}, ${lngDisplay}</td>
        <td class="text-end">${actions.join('')}</td>`;
      tbody.appendChild(tr);
    });
  }

  function updateLocationStats(list){
    const total = list.length;
    const orgSet = new Set(list.map(l => (l.organization || '').trim()).filter(Boolean));
    assignIfExists('locTotal', total);
    assignIfExists('locOrgs', orgSet.size || '0');
  }

  function populateOrganizationFilter(list){
    const select = document.getElementById('locFilterOrg');
    if(!select) return;
    const current = select.value;
    select.innerHTML = '<option value="all">All organizations</option>';
    const orgs = Array.from(new Set(list.map(l => (l.organization || '').trim()).filter(Boolean))).sort();
    orgs.forEach(org => {
      const option = document.createElement('option');
      option.value = org.toLowerCase();
      option.textContent = org;
      select.appendChild(option);
    });
    if(current && current !== 'all') select.value = current;
  }

  function showCreateLocation(){ toggleCreateLocation(true); }
  function hideCreateLocation(){ toggleCreateLocation(false); }
  function toggleCreateLocation(show){
    if(show) cancelEditLocation();
    const card = document.getElementById('createLocation');
    if(card) card.classList.toggle('d-none', !show);
  }

  async function createLocation(){
    cancelEditLocation();
    const payload = {
      name: document.getElementById('locName').value,
      address: document.getElementById('locAddress').value,
      latitude: parseFloat(document.getElementById('locLat').value),
      longitude: parseFloat(document.getElementById('locLng').value),
      organization: document.getElementById('locOrg').value
    };
    if(Number.isNaN(payload.latitude)) payload.latitude = 0;
    if(Number.isNaN(payload.longitude)) payload.longitude = 0;
    const response = await apiFetch('/api/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if(response.ok){
      hideCreateLocation();
      resetInputs(['locName','locOrg','locAddress','locLat','locLng']);
      loadLocations();
    }
  }

  function beginEditLocation(id){
    const loc = state.locationsCache.find(l => l.id === id);
    if(!loc) return;
    hideCreateLocation();
    const card = document.getElementById('editLocation');
    if(card) card.classList.remove('d-none');
    assignIfExists('editLocId', id);
    assignIfExists('editLocName', loc.name);
    assignIfExists('editLocOrg', loc.organization || '');
    assignIfExists('editLocAddress', loc.address || '');
    assignIfExists('editLocLat', loc.latitude ?? '');
    assignIfExists('editLocLng', loc.longitude ?? '');
  }

  function cancelEditLocation(){
    const card = document.getElementById('editLocation');
    if(card) card.classList.add('d-none');
    ['editLocId','editLocName','editLocOrg','editLocAddress','editLocLat','editLocLng'].forEach(id => assignIfExists(id, ''));
  }

  async function saveLocationEdit(){
    const idValue = document.getElementById('editLocId')?.value;
    const id = parseInt(idValue || '0', 10);
    if(!id) return;
    const payload = {
      id,
      name: document.getElementById('editLocName').value,
      organization: document.getElementById('editLocOrg').value,
      address: document.getElementById('editLocAddress').value,
      latitude: parseFloat(document.getElementById('editLocLat').value),
      longitude: parseFloat(document.getElementById('editLocLng').value)
    };
    if(Number.isNaN(payload.latitude)) payload.latitude = 0;
    if(Number.isNaN(payload.longitude)) payload.longitude = 0;
    await apiFetch(`/api/locations/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    cancelEditLocation();
    loadLocations();
  }

  async function removeLocation(id){
    if(!confirm('Delete this location and its inventory?')) return;
    await apiFetch(`/api/locations/${id}`, { method: 'DELETE' });
    loadLocations();
  }

  // ----------------------------------------------------------------------
  // Location detail
  // ----------------------------------------------------------------------
  async function initLocation(id){
    state.currentLocation = id;
    const hasAuth = !!state.token;
    // Only build hub & join group if authenticated
    if(hasAuth){
      await ensureHub();
      await joinLocationGroup(id);
    }
    await loadLocation(id);
    // Load distribution logs only for Admin/Volunteer
    if(state.user && (state.user.role === 'Admin' || state.user.role === 'Volunteer')){
      await loadDistribution(id);
    }
  }

  async function loadLocation(id){
    const response = await fetch(`/api/locations/${id}`);
    if(!response.ok) return;
    const location = await response.json();
    state.currentLocationData = location;
    renderLocationHeader(location);
    renderInventory(location);

    // Permissions
    const canEditInventory = state.user && (state.user.role === 'Admin' || state.user.role === 'Volunteer');
    const canEditLocation = state.user && state.user.role === 'Admin';
    const canDeleteLocation = state.user && state.user.role === 'Admin';

    const editBtn = document.getElementById('btnEditLoc');
    const delBtn = document.getElementById('btnDeleteLoc');
    if(editBtn) editBtn.classList.toggle('d-none', !canEditLocation);
    if(delBtn) delBtn.classList.toggle('d-none', !canDeleteLocation);

    if(canEditInventory){
      document.getElementById('addItemBox')?.classList.remove('d-none');
      document.getElementById('distBox')?.classList.remove('d-none');
      buildDistributionSelect(location.inventory);
    }
  }

  function renderLocationHeader(location){
    assignIfExists('locTitle', `${location.name} (#${location.id})`);
    assignIfExists('locMeta', `${location.address} • ${location.organization || 'Unassigned'} • Lat ${location.latitude} / Lng ${location.longitude}`);
    if(state.user?.role === 'Admin'){
      document.getElementById('btnEditLoc')?.classList.remove('d-none');
      document.getElementById('btnDeleteLoc')?.classList.remove('d-none');
      const editCard = document.getElementById('editLocationCard');
      if(editCard && !editCard.classList.contains('d-none')) populateEditLocationCard(location);
    } else {
      document.getElementById('btnEditLoc')?.classList.add('d-none');
      document.getElementById('btnDeleteLoc')?.classList.add('d-none');
      toggleEditLocationDetail(false);
    }
  }

  function populateEditLocationCard(location){
    assignIfExists('editLocName', location.name || '');
    assignIfExists('editLocOrg', location.organization || '');
    assignIfExists('editLocAddress', location.address || '');
    assignIfExists('editLocLat', location.latitude ?? '');
    assignIfExists('editLocLng', location.longitude ?? '');
  }

  function toggleEditLocationDetail(show){
    const card = document.getElementById('editLocationCard');
    if(!card) return;
    if(show){
      populateEditLocationCard(state.currentLocationData || {});
      card.classList.remove('d-none');
    } else {
      card.classList.add('d-none');
      assignIfExists('editLocMsg', '');
    }
  }

  // NEW: shim to match earlier references
  function toggleEditLocation(show){
    toggleEditLocationDetail(!!show);
  }

  async function updateLocation(){
    if(!state.currentLocation) return;
    if(!state.user || state.user.role !== 'Admin'){ return; }
    const msg = document.getElementById('editLocMsg');
    const payload = {
      id: state.currentLocation,
      name: document.getElementById('editLocName').value.trim(),
      organization: document.getElementById('editLocOrg').value.trim(),
      address: document.getElementById('editLocAddress').value.trim(),
      latitude: parseFloat(document.getElementById('editLocLat').value || '0'),
      longitude: parseFloat(document.getElementById('editLocLng').value || '0')
    };
    if(!payload.name){ if(msg) msg.textContent = 'Name is required.'; return; }
    try {
      const response = await apiFetch(`/api/locations/${state.currentLocation}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if(response.ok){
        if(msg){ msg.textContent = 'Saved.'; msg.classList.remove('text-danger'); msg.classList.add('text-success'); }
        await loadLocation(state.currentLocation);
        setTimeout(()=> toggleEditLocation(false), 600);
      } else {
        if(msg){ msg.textContent = 'Save failed.'; msg.classList.add('text-danger'); }
      }
    } catch (e){
      if(msg){ msg.textContent = 'Error saving.'; msg.classList.add('text-danger'); }
    }
  }

  async function deleteLocation(){
    if(!state.currentLocation) return;
    if(!state.user || state.user.role !== 'Admin') return;
    if(!confirm('Delete this location and all related records?')) return;
    try {
      const response = await apiFetch(`/api/locations/${state.currentLocation}`, { method: 'DELETE' });
      if(response.ok){
        window.location = '/locations';
      } else {
        alert('Delete failed');
      }
    } catch { alert('Delete error'); }
  }

  function renderInventory(location){
    const tbody = document.querySelector('#invTable tbody');
    const counter = document.getElementById('invCount');
    if(!tbody) return;
    tbody.innerHTML = '';
    location.inventory.forEach(item => tbody.appendChild(renderInventoryRow(item, location.id)));
    if(counter) counter.textContent = `${location.inventory.length} items`;
  }

  function renderInventoryRow(item, locationId){
    const tr = document.createElement('tr');
    const expires = item.expirationDate ? item.expirationDate.split('T')[0] : 'No date';
    const canManage = state.user && (state.user.role === 'Admin' || state.user.role === 'Volunteer');
    const deleteDisabled = state.user?.role === 'Admin' ? '' : 'disabled';
    const actions = canManage ? `
      <div class="btn-group btn-group-sm" role="group">
        <button class="btn btn-outline-secondary" type="button" onclick="EFApp.adjustQty(${item.id}, ${locationId}, 1)">+1</button>
        <button class="btn btn-outline-secondary" type="button" onclick="EFApp.adjustQty(${item.id}, ${locationId}, -1)">-1</button>
        <button class="btn btn-danger" type="button" onclick="EFApp.deleteItem(${item.id}, ${locationId})" ${deleteDisabled}>Remove</button>
      </div>` : '';
    tr.innerHTML = `
      <td>
        <div class="fw-semibold">${item.foodType}</div>
        <div class="text-muted small">Expires ${expires}</div>
      </td>
      <td class="fw-semibold" id="qty-${item.id}">${item.quantity}</td>
      <td class="text-muted small">${expires}</td>
      <td class="text-end">${actions}</td>`;
    return tr;
  }

  function buildDistributionSelect(items){
    const select = document.getElementById('distItem');
    if(!select) return;
    select.innerHTML = '';
    items.forEach(item => {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = `${item.foodType} (${item.quantity})`;
      select.appendChild(option);
    });
  }

  async function createItem(){
    const locationId = state.currentLocation ?? parseInt(window.location.pathname.split('/').pop(), 10);
    const payload = {
      locationId,
      foodType: document.getElementById('itemFood').value,
      quantity: parseInt(document.getElementById('itemQty').value || '0', 10),
      expirationDate: document.getElementById('itemExp').value || null
    };
    const response = await apiFetch('/api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if(response.ok){
      resetInputs(['itemFood','itemQty','itemExp']);
      loadLocation(locationId);
    }
  }

  async function adjustQty(itemId, locationId, delta){
    const response = await fetch(`/api/locations/${locationId}`);
    if(!response.ok) return;
    const location = await response.json();
    const item = location.inventory.find(entry => entry.id === itemId);
    if(!item) return;
    item.quantity = Math.max(0, item.quantity + delta);
    await apiFetch(`/api/inventory/${itemId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item)
    });
    updateQuantityCell(itemId, item.quantity);
  }

  async function deleteItem(itemId, locationId){
    if(!confirm('Remove this inventory item?')) return;
    await apiFetch(`/api/inventory/${itemId}`, { method: 'DELETE' });
    loadLocation(locationId);
  }

  async function logDistribution(){
    const locationId = state.currentLocation ?? parseInt(window.location.pathname.split('/').pop(), 10);
    const payload = {
      inventoryItemId: parseInt(document.getElementById('distItem').value, 10),
      quantity: parseInt(document.getElementById('distQty').value || '0', 10),
      recipientName: document.getElementById('distRec').value,
      recipientIdentifier: document.getElementById('distId').value
    };
    const response = await apiFetch('/api/distribution', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if(response.ok){
      resetInputs(['distQty','distRec','distId']);
      loadLocation(locationId);
      loadDistribution(locationId);
    }
  }

  async function loadDistribution(locationId){
    let response;
    try {
      response = await apiFetch(`/api/distribution/location/${locationId}`);
    } catch {
      return;
    }
    if(response.status === 404) return;
    if(!response.ok) return;
    const logs = await response.json();
    const list = document.getElementById('distLogs');
    if(!list) return;
    list.innerHTML = '';
    logs.forEach(log => {
      const li = document.createElement('li');
      li.innerHTML = `<strong>${new Date(log.timestamp).toLocaleString()}</strong> - Item ${log.inventoryItemId} -> ${log.quantityDistributed} for ${log.recipientName}`;
      list.appendChild(li);
    });
  }

  // ----------------------------------------------------------------------
  // Search
  // ----------------------------------------------------------------------
  function setupGeolocation(){
    if(!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(position => {
      assignIfExists('searchLat', position.coords.latitude.toFixed(5));
      assignIfExists('searchLng', position.coords.longitude.toFixed(5));
      assignIfExists('searchTip', 'Coordinates detected from your device.');
    }, () => assignIfExists('searchTip', 'Enter your location to get precise results.'));
  }

  async function runSearch(){
    const lat = document.getElementById('searchLat').value;
    const lng = document.getElementById('searchLng').value;
    const food = document.getElementById('searchFood').value;
    const max = document.getElementById('searchMax').value || 5;
    const response = await fetch(`/api/search/nearest?lat=${lat}&lng=${lng}&foodType=${encodeURIComponent(food)}&max=${max}`);
    if(!response.ok) return;
    const results = await response.json();
    renderSearchTable(results);
    renderSearchCards(results);
  }

  function renderSearchTable(results){
    const tbody = document.querySelector('#searchResults tbody');
    if(!tbody) return;
    tbody.innerHTML = '';
    if(!results.length){
      const row = document.createElement('tr');
      row.innerHTML = '<td colspan="4" class="table-empty">No matching supplies found.</td>';
      tbody.appendChild(row);
      return;
    }
    results.forEach(result => {
      const row = document.createElement('tr');
      row.innerHTML = `
        <td><a href="/locations/${result.id}">${result.name}</a></td>
        <td>${result.address}</td>
        <td>${Math.round(result.distance)} m</td>
        <td>${result.availableQty}</td>`;
      tbody.appendChild(row);
    });
  }

  function renderSearchCards(results){
    const grid = document.getElementById('searchCards');
    if(!grid) return;
    grid.innerHTML = '';
    if(!results.length){
      const empty = document.createElement('div');
      empty.className = 'col-12';
      empty.innerHTML = '<div class="results-card text-center text-muted">No nearby inventory fits your criteria yet.</div>';
      grid.appendChild(empty);
      return;
    }
    results.forEach(result => {
      const col = document.createElement('div');
      col.className = 'col-lg-4 col-md-6';
      col.innerHTML = `
        <div class="results-card animate-fade">
          <div class="d-flex justify-content-between align-items-start mb-2">
            <h5 class="mb-0">${result.name}</h5>
            <span class="qty-pill"><span class="badge bg-primary">${result.availableQty}</span> in stock</span>
          </div>
          <div class="text-muted small mb-2">${result.address}</div>
          <div class="distance">${Math.round(result.distance)} meters away</div>
          <a class="btn btn-outline-primary btn-sm mt-3" href="/locations/${result.id}">View location</a>
        </div>`;
      grid.appendChild(col);
    });
  }

  async function quickSearch(){
    const food = document.getElementById('qsFood').value || 'Rice';
    const max = document.getElementById('qsMax').value || 3;
    let lat = 33.75;
    let lng = -84.39;
    if(navigator.geolocation){
      try {
        await new Promise(resolve => navigator.geolocation.getCurrentPosition(position => {
          lat = position.coords.latitude;
          lng = position.coords.longitude;
          resolve();
        }, () => resolve(), { timeout: 1500 }));
      } catch {}
    }
    const response = await fetch(`/api/search/nearest?lat=${lat}&lng=${lng}&foodType=${encodeURIComponent(food)}&max=${max}`);
    const results = response.ok ? await response.json() : [];
    const list = document.getElementById('qsResults');
    if(!list) return;
    list.innerHTML = '';
    if(!results.length){
      list.innerHTML = '<li class="text-muted">No nearby supplies.</li>';
      return;
    }
    results.forEach(entry => {
      const li = document.createElement('li');
      li.innerHTML = `<a href="/locations/${entry.id}" class="fw-semibold">${entry.name}</a>
        <span class="badge bg-primary ms-2">${entry.availableQty}</span>
        <span class="text-muted ms-1">${Math.round(entry.distance)} m</span>`;
      list.appendChild(li);
    });
  }

  function assignIfExists(id, value){
    const el = document.getElementById(id);
    if(!el) return;
    if('value' in el && !(el instanceof HTMLDivElement)) el.value = value;
    else el.textContent = value;
  }

  function resetInputs(ids){ ids.forEach(id => assignIfExists(id, '')); }

  function ensureLocationsPage(){
    const table = document.getElementById('locTable');
    if(!table) return; // not on locations page
    // Avoid duplicate loads
    if(state._locLoadedOnce) return;
    state._locLoadedOnce = true;
    loadLocations();
  }

  window.EFApp = {
    loadLocations,
    showCreateLocation,
    hideCreateLocation,
    createLocation,
    applyLocationFilters,
    beginEditLocation,
    cancelEditLocation,
    saveLocationEdit,
    removeLocation,
    initLocation,
    createItem,
    adjustQty,
    deleteItem,
    toggleEditLocation,
    updateLocation,
    deleteLocation,
    logDistribution,
    runSearch,
    setupGeolocation,
    quickSearch,
    logout,
    reloadLocations: loadLocations,
  };

  window.logout = logout;
  window.loadLocations = loadLocations;
  window.showCreateLocation = showCreateLocation;
  window.hideCreateLocation = hideCreateLocation;
  window.createLocation = createLocation;
  window.applyLocationFilters = applyLocationFilters;
  window.beginEditLocation = beginEditLocation;
  window.cancelEditLocation = cancelEditLocation;
  window.saveLocationEdit = saveLocationEdit;
  window.removeLocation = removeLocation;
  window.toggleEditLocation = toggleEditLocation;
  window.updateLocation = updateLocation;
  window.deleteLocation = deleteLocation;
  window.initLocation = initLocation;
  window.createItem = createItem;
  window.adjustQty = adjustQty;
  window.deleteItem = deleteItem;
  window.logDistribution = logDistribution;
  window.runSearch = runSearch;
  window.setupGeolocation = setupGeolocation;
  window.quickSearch = quickSearch;

  // auto trigger load when on /locations without depending solely on Razor section
  const path = window.location.pathname.toLowerCase();
  if(path === '/locations' || path === '/locations/'){
    // slight delay to ensure table exists
    setTimeout(() => {
      if(state.locationsCache.length === 0) loadLocations();
    }, 50);
  }

  // Hook after DOM ready
  document.addEventListener('DOMContentLoaded', () => {
    ensureLocationsPage();
  });
  // Also attempt immediate (in case script loaded after DOM already parsed)
  if(document.readyState === 'interactive' || document.readyState === 'complete'){
    ensureLocationsPage();
  }
})();

