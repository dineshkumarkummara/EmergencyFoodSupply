using EmergencyFoodSupply.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EmergencyFoodSupply.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class SearchController : ControllerBase
{
    private readonly AppDbContext _db;
    public SearchController(AppDbContext db){ _db = db; }

    [HttpGet("nearest")]
    [AllowAnonymous]
    public async Task<IActionResult> Nearest([FromQuery] double lat, [FromQuery] double lng, [FromQuery] string foodType, [FromQuery] int max = 5)
    {
        var locations = await _db.Locations.Include(l=>l.Inventory).ToListAsync();
        const double R = 6371e3; // meters
        double ToRad(double d) => d * Math.PI / 180d;
        double Distance(double lat1,double lon1,double lat2,double lon2){
            var dLat = ToRad(lat2-lat1);
            var dLon = ToRad(lon2-lon1);
            var a = Math.Sin(dLat/2)*Math.Sin(dLat/2) + Math.Cos(ToRad(lat1))*Math.Cos(ToRad(lat2))*Math.Sin(dLon/2)*Math.Sin(dLon/2);
            var c = 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1-a));
            return R * c; // meters
        }
        var now = DateTime.UtcNow;
        var results = locations
            .Select(l => new {
                Location = l,
                Distance = Distance(lat, lng, l.Latitude, l.Longitude),
                AvailableQty = l.Inventory.Where(i=>string.Equals(i.FoodType, foodType, System.StringComparison.OrdinalIgnoreCase) && (i.ExpirationDate == null || i.ExpirationDate > now) && i.Quantity>0).Sum(i=>i.Quantity)
            })
            .Where(r=>r.AvailableQty > 0)
            .OrderBy(r=>r.Distance)
            .Take(max)
            .Select(r=> new { r.Location.Id, r.Location.Name, r.Location.Address, r.Distance, r.AvailableQty });
        return Ok(results);
    }
}
