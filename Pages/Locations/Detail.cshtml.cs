using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.AspNetCore.Mvc;

public class LocationDetailModel : PageModel
{
    [FromRoute] public int Id { get; set; }
    public void OnGet(int id){ Id = id; }
}
