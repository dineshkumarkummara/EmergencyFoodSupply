using Microsoft.EntityFrameworkCore;
using EmergencyFoodSupply.Services;
using EmergencyFoodSupply.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using System.Text;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllersWithViews();
builder.Services.AddRazorPages(); // Added for Razor Pages

builder.Services.AddDbContext<EmergencyFoodSupply.Data.AppDbContext>(opt =>
    opt.UseSqlite(builder.Configuration.GetConnectionString("DefaultConnection") ?? "Data Source=emergency.db"));

builder.Services.AddScoped<IJwtService, JwtService>();
builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
}).AddJwtBearer(options =>
{
    options.TokenValidationParameters = new Microsoft.IdentityModel.Tokens.TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = builder.Configuration["Jwt:Issuer"],
        ValidAudience = builder.Configuration["Jwt:Audience"],
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"]!))
    };
    options.Events = new JwtBearerEvents
    {
        OnMessageReceived = context =>
        {
            var accessToken = context.Request.Query["access_token"];
            var path = context.HttpContext.Request.Path;
            if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs/inventory"))
            {
                context.Token = accessToken;
            }
            return Task.CompletedTask;
        }
    };
});

builder.Services.AddAuthorization();

builder.Services.AddSignalR();

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

// Seed database (expanded)
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<EmergencyFoodSupply.Data.AppDbContext>();
    db.Database.EnsureCreated();
    var jwtSvc = scope.ServiceProvider.GetRequiredService<IJwtService>();

    if (!db.Users.Any())
    {
        jwtSvc.CreatePasswordHash("Admin#123", out var hash, out var salt);
        db.Users.Add(new AppUser { Username = "admin", PasswordHash = hash, PasswordSalt = salt, Role = "Admin" });
        jwtSvc.CreatePasswordHash("Volunteer#123", out hash, out salt);
        db.Users.Add(new AppUser { Username = "vol", PasswordHash = hash, PasswordSalt = salt, Role = "Volunteer" });
        jwtSvc.CreatePasswordHash("Viewer#123", out hash, out salt);
        db.Users.Add(new AppUser { Username = "viewer", PasswordHash = hash, PasswordSalt = salt, Role = "Viewer" });
        jwtSvc.CreatePasswordHash("Coordinator#123", out hash, out salt);
        db.Users.Add(new AppUser { Username = "coord", PasswordHash = hash, PasswordSalt = salt, Role = "Admin" });
    }

    var now = DateTime.UtcNow;

    if (!db.Locations.Any())
    {
        var locs = new List<Location>
        {
            new() { Name = "Central Shelter", Address = "100 Main St", Latitude = 33.7490, Longitude = -84.3880, Organization = "City" },
            new() { Name = "West Food Bank", Address = "200 West St", Latitude = 33.7550, Longitude = -84.4000, Organization = "FoodBank" },
            new() { Name = "East Relief Center", Address = "12 East Ave", Latitude = 33.7482, Longitude = -84.3705, Organization = "RedCross" },
            new() { Name = "North High School Shelter", Address = "800 North Rd", Latitude = 33.7701, Longitude = -84.3902, Organization = "Gov" },
            new() { Name = "Downtown Hub", Address = "50 Peachtree Center", Latitude = 33.7573, Longitude = -84.3847, Organization = "NGO" },
            new() { Name = "Mobile Unit A", Address = "I-85 Exit 90", Latitude = 33.7800, Longitude = -84.4100, Organization = "MobileTeam" }
        };
        db.Locations.AddRange(locs);
        db.SaveChanges();

        // Build inventory for each location
        var inv = new List<InventoryItem>();
        InventoryItem Add(int locId,string food,int qty,int months)=> new(){ LocationId = locId, FoodType = food, Quantity = qty, ExpirationDate = now.AddMonths(months)};
        foreach (var l in locs)
        {
            inv.AddRange(new[]
            {
                Add(l.Id, "Rice", Random.Shared.Next(150,600), 6),
                Add(l.Id, "Beans", Random.Shared.Next(100,400), 5),
                Add(l.Id, "CannedFood", Random.Shared.Next(200,800), 12),
                Add(l.Id, "Water", Random.Shared.Next(500,1500), 10),
                Add(l.Id, "BabyFormula", Random.Shared.Next(20,120), 4)
            });
        }
        // Add a few special items at specific hubs
        inv.Add(Add(locs[4].Id, "GlutenFreeKits", 60, 3));
        inv.Add(Add(locs[2].Id, "MedicalNutrition", 40, 2));
        db.InventoryItems.AddRange(inv);
        db.SaveChanges();

        // Create sample distribution logs (simulate reductions)
        var sampleLogs = new List<DistributionLog>();
        var someItems = db.InventoryItems.Take(8).ToList();
        int rec = 1;
        foreach (var item in someItems)
        {
            var qtyDist = Math.Min( (int)Math.Ceiling(item.Quantity * 0.05), 25);
            item.Quantity -= qtyDist; // reflect distribution
            sampleLogs.Add(new DistributionLog
            {
                InventoryItemId = item.Id,
                LocationId = item.LocationId,
                QuantityDistributed = qtyDist,
                RecipientName = $"Family {rec}",
                RecipientIdentifier = $"CASE-{1000+rec}",
                Timestamp = DateTime.UtcNow.AddMinutes(-15 * rec)
            });
            rec++;
        }
        db.DistributionLogs.AddRange(sampleLogs);
        db.SaveChanges();
    }
    else if (db.Locations.Any() && !db.InventoryItems.Any())
    {
        // NEW: Backfill inventory if locations pre-exist (user deleted DB partially earlier)
        var existingLocs = db.Locations.ToList();
        var inv = new List<InventoryItem>();
        InventoryItem Add(int locId,string food,int qty,int months)=> new(){ LocationId = locId, FoodType = food, Quantity = qty, ExpirationDate = now.AddMonths(months)};
        foreach (var l in existingLocs)
        {
            inv.AddRange(new[]
            {
                Add(l.Id, "Rice", Random.Shared.Next(120,500), 6),
                Add(l.Id, "Beans", Random.Shared.Next(80,350), 5),
                Add(l.Id, "CannedFood", Random.Shared.Next(150,700), 12),
                Add(l.Id, "Water", Random.Shared.Next(400,1400), 10),
                Add(l.Id, "BabyFormula", Random.Shared.Next(15,100), 4)
            });
        }
        db.InventoryItems.AddRange(inv);
        db.SaveChanges();

        // Seed a few distribution logs to demonstrate history
        var logs = new List<DistributionLog>();
        var firstTen = db.InventoryItems.Take(6).ToList();
        int r = 1;
        foreach (var it in firstTen)
        {
            var d = Math.Min( (int)Math.Ceiling(it.Quantity * 0.04), 20);
            it.Quantity -= d;
            logs.Add(new DistributionLog
            {
                InventoryItemId = it.Id,
                LocationId = it.LocationId,
                QuantityDistributed = d,
                RecipientName = $"SeedFam {r}",
                RecipientIdentifier = $"SEED-{r}",
                Timestamp = DateTime.UtcNow.AddMinutes(-10 * r)
            });
            r++;
        }
        db.DistributionLogs.AddRange(logs);
        db.SaveChanges();
    }

    // If locations existed but no distributions (e.g., previous minimal seed) add baseline distributions once
    if (!db.DistributionLogs.Any() && db.InventoryItems.Any())
    {
        var firstItems = db.InventoryItems.Take(5).ToList();
        int i = 1;
        foreach (var it in firstItems)
        {
            var d = Math.Min(10, it.Quantity / 10);
            it.Quantity -= d;
            db.DistributionLogs.Add(new DistributionLog
            {
                InventoryItemId = it.Id,
                LocationId = it.LocationId,
                QuantityDistributed = d,
                RecipientName = $"InitCase {i}",
                RecipientIdentifier = $"INIT-{i}",
                Timestamp = DateTime.UtcNow.AddHours(-i)
            });
            i++;
        }
        db.SaveChanges();
    }
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseExceptionHandler("/Home/Error");
    app.UseHsts();
    app.UseSwagger();
    app.UseSwaggerUI(c => {
        c.SwaggerEndpoint("/swagger/v1/swagger.json", "Emergency Food API v1");
    });
}

app.UseHttpsRedirection();
app.UseStaticFiles();
app.UseRouting();
app.UseAuthentication();
app.UseAuthorization();

app.MapRazorPages(); // Map Razor Pages

app.MapControllerRoute(
    name: "default",
    pattern: "{controller=Home}/{action=Index}/{id?}");

app.MapControllers();
app.MapHub<EmergencyFoodSupply.Hubs.InventoryHub>("/hubs/inventory");

app.Run();

// Expose Program for integration tests
public partial class Program { }
