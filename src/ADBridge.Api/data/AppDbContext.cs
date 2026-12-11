using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : IdentityDbContext<AppUser>(options)
{
    public DbSet<Placement> Placements => Set<Placement>();
    public DbSet<AdRequest> AdRequests => Set<AdRequest>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<Placement>(entity =>
        {
            entity.HasOne<AppUser>().WithMany().HasForeignKey(item => item.OwnerId);
            entity.HasIndex(item => new { item.IsPublished, item.CityKey, item.Format });
        });

        builder.Entity<AdRequest>()
            .HasOne<AppUser>().WithMany().HasForeignKey(item => item.OwnerId);
    }
}
