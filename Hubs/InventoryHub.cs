using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace EmergencyFoodSupply.Hubs;

[Authorize]
public class InventoryHub : Hub
{
    public async Task JoinLocationGroup(int locationId)
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, $"loc-{locationId}");
    }
    public async Task LeaveLocationGroup(int locationId)
    {
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, $"loc-{locationId}");
    }
}
