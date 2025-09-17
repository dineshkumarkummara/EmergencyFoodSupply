using EmergencyFoodSupply.Data;
using EmergencyFoodSupply.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EmergencyFoodSupply.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class LocationsController : ControllerBase
{
    private readonly AppDbContext _db;
    public LocationsController(AppDbContext db) { _db = db; }

    [HttpGet]
    [AllowAnonymous]
    public async Task<IEnumerable<Location>> GetAll() => await _db.Locations
        .Include(l => l.Inventory)
        .AsNoTracking()
        .ToListAsync();

    [HttpGet("{id}")]
    [AllowAnonymous]
    public async Task<ActionResult<Location>> Get(int id)
    {
        var loc = await _db.Locations.Include(l=>l.Inventory).FirstOrDefaultAsync(l=>l.Id==id);
        return loc == null ? NotFound() : loc;
    }

    [HttpPost]
    [Authorize(Roles="Admin")]
    public async Task<ActionResult<Location>> Create(Location loc)
    {
        _db.Locations.Add(loc);
        await _db.SaveChangesAsync();
        return CreatedAtAction(nameof(Get), new { id = loc.Id }, loc);
    }

    [HttpPut("{id}")]
    [Authorize(Roles="Admin")]
    public async Task<IActionResult> Update(int id, Location update)
    {
        if (id != update.Id) return BadRequest();
        _db.Entry(update).State = EntityState.Modified;
        await _db.SaveChangesAsync();
        return NoContent();
    }

    [HttpDelete("{id}")]
    [Authorize(Roles="Admin")]
    public async Task<IActionResult> Delete(int id)
    {
        var loc = await _db.Locations.FindAsync(id);
        if (loc == null) return NotFound();
        _db.Locations.Remove(loc);
        await _db.SaveChangesAsync();
        return NoContent();
    }
}
