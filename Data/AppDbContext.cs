using EmergencyFoodSupply.Models;
using Microsoft.EntityFrameworkCore;

namespace EmergencyFoodSupply.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<Location> Locations => Set<Location>();
    public DbSet<InventoryItem> InventoryItems => Set<InventoryItem>();
    public DbSet<DistributionLog> DistributionLogs => Set<DistributionLog>();
    public DbSet<AppUser> Users => Set<AppUser>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.Entity<Location>()
            .HasMany(l => l.Inventory)
            .WithOne(i => i.Location!)
            .HasForeignKey(i => i.LocationId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
