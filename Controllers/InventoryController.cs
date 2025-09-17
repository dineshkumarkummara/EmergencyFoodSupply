using EmergencyFoodSupply.Data;
using EmergencyFoodSupply.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using EmergencyFoodSupply.Hubs;

namespace EmergencyFoodSupply.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class InventoryController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IHubContext<InventoryHub> _hub;
    public InventoryController(AppDbContext db, IHubContext<InventoryHub> hub) { _db = db; _hub = hub; }

    [HttpGet("location/{locationId}")]
    [AllowAnonymous]
    public async Task<IEnumerable<InventoryItem>> ByLocation(int locationId)
        => await _db.InventoryItems.Where(i=>i.LocationId==locationId).AsNoTracking().ToListAsync();

    [HttpPost]
    [Authorize(Roles="Admin,Volunteer")]
    public async Task<ActionResult<InventoryItem>> Create(InventoryItem item)
    {
        _db.InventoryItems.Add(item);
        await _db.SaveChangesAsync();
        await _hub.Clients.Group($"loc-{item.LocationId}").SendAsync("inventoryUpdated", new { action="create", item });
        return item;
    }

    [HttpPut("{id}")]
    [Authorize(Roles="Admin,Volunteer")]
    public async Task<IActionResult> Update(int id, InventoryItem update)
    {
        if (id != update.Id) return BadRequest();
        _db.Entry(update).State = EntityState.Modified;
        await _db.SaveChangesAsync();
        await _hub.Clients.Group($"loc-{update.LocationId}").SendAsync("inventoryUpdated", new { action="update", item = update });
        return NoContent();
    }

    [HttpDelete("{id}")]
    [Authorize(Roles="Admin")]
    public async Task<IActionResult> Delete(int id)
    {
        var item = await _db.InventoryItems.FindAsync(id);
        if (item == null) return NotFound();
        var locId = item.LocationId;
        _db.InventoryItems.Remove(item);
        await _db.SaveChangesAsync();
        await _hub.Clients.Group($"loc-{locId}").SendAsync("inventoryUpdated", new { action="delete", id });
        return NoContent();
    }
}
