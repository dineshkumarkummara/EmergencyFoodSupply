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
public class DistributionController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IHubContext<InventoryHub> _hub;
    public DistributionController(AppDbContext db, IHubContext<InventoryHub> hub) { _db = db; _hub = hub; }

    [HttpPost]
    [Authorize(Roles="Admin,Volunteer")]
    public async Task<ActionResult<DistributionLog>> Log(DistributionDto dto)
    {
        var item = await _db.InventoryItems.FirstOrDefaultAsync(i => i.Id == dto.InventoryItemId);
        if (item == null) return NotFound("Item not found");
        if (item.Quantity < dto.Quantity) return BadRequest("Insufficient quantity");
        item.Quantity -= dto.Quantity;
        var log = new DistributionLog
        {
            InventoryItemId = item.Id,
            LocationId = item.LocationId,
            QuantityDistributed = dto.Quantity,
            RecipientName = dto.RecipientName,
            RecipientIdentifier = dto.RecipientIdentifier
        };
        _db.DistributionLogs.Add(log);
        await _db.SaveChangesAsync();
        await _hub.Clients.Group($"loc-{item.LocationId}").SendAsync("inventoryUpdated", new { action="distribution", itemId = item.Id, newQty = item.Quantity });
        return log;
    }

    [HttpGet("location/{locationId}")]
    [Authorize(Roles="Admin,Volunteer")]
    public async Task<IEnumerable<DistributionLog>> ByLocation(int locationId) =>
        await _db.DistributionLogs.Where(l => l.LocationId == locationId).OrderByDescending(l=>l.Timestamp).Take(100).AsNoTracking().ToListAsync();
}

public record DistributionDto(int InventoryItemId, int Quantity, string RecipientName, string RecipientIdentifier);
