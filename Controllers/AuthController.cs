using EmergencyFoodSupply.Data;
using EmergencyFoodSupply.Models;
using EmergencyFoodSupply.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EmergencyFoodSupply.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IJwtService _jwt;
    public AuthController(AppDbContext db, IJwtService jwt)
    {
        _db = db; _jwt = jwt;
    }

    [HttpPost("register")] // Admin can seed new users (temporarily open for demo)
    public async Task<IActionResult> Register(RegisterDto dto)
    {
        if (await _db.Users.AnyAsync(u => u.Username == dto.Username)) return BadRequest("Username taken");
        _jwt.CreatePasswordHash(dto.Password, out var hash, out var salt);
        var user = new AppUser { Username = dto.Username, PasswordHash = hash, PasswordSalt = salt, Role = dto.Role ?? "Volunteer" };
        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        return Ok(new { user.Id, user.Username, user.Role });
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginDto dto)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Username == dto.Username);
        if (user == null) return Unauthorized();
        if (!_jwt.VerifyPassword(dto.Password, user.PasswordHash, user.PasswordSalt)) return Unauthorized();
        var token = _jwt.GenerateToken(user);
        return Ok(new { token, user = new { user.Id, user.Username, user.Role } });
    }
}

public record RegisterDto(string Username, string Password, string? Role);
public record LoginDto(string Username, string Password);
