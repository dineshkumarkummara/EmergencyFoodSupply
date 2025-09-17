using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace EmergencyFoodSupply.Models;

public class Location
{
    public int Id { get; set; }
    [Required]
    public string Name { get; set; } = string.Empty;
    [Required]
    public string Address { get; set; } = string.Empty;
    public double Latitude { get; set; }
    public double Longitude { get; set; }
    public string Organization { get; set; } = string.Empty;
    public ICollection<InventoryItem> Inventory { get; set; } = new List<InventoryItem>();
}

public class InventoryItem
{
    public int Id { get; set; }
    [Required]
    public string FoodType { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public DateTime? ExpirationDate { get; set; }
    [ForeignKey("Location")] public int LocationId { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public Location? Location { get; set; }
}

public class DistributionLog
{
    public int Id { get; set; }
    public DateTime Timestamp { get; set; } = DateTime.UtcNow;
    public string RecipientName { get; set; } = string.Empty;
    public string RecipientIdentifier { get; set; } = string.Empty; // e.g., ID or phone
    public int LocationId { get; set; }
    public Location? Location { get; set; }
    public int InventoryItemId { get; set; }
    public InventoryItem? InventoryItem { get; set; }
    public int QuantityDistributed { get; set; }
}

public class AppUser
{
    public int Id { get; set; }
    [Required]
    public string Username { get; set; } = string.Empty;
    [Required]
    public byte[] PasswordHash { get; set; } = Array.Empty<byte>();
    [Required]
    public byte[] PasswordSalt { get; set; } = Array.Empty<byte>();
    public string Role { get; set; } = "Volunteer"; // Admin, Volunteer, Viewer
}
