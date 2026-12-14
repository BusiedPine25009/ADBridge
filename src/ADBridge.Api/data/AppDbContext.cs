using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace ADBridge.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : IdentityDbContext<AppUser>(options)
{
    public DbSet<Placement> Placements => Set<Placement>();
    public DbSet<AdRequest> AdRequests => Set<AdRequest>();

    public DbSet<RecordPhoto> RecordPhotos => Set<RecordPhoto>();
    public DbSet<PlacementOffer> PlacementOffers => Set<PlacementOffer>();
    public DbSet<PlacementDeal> PlacementDeals => Set<PlacementDeal>();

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

        builder.Entity<RecordPhoto>(entity =>
        {
            entity.ToTable(table => table.HasCheckConstraint("CK_RecordPhoto_Parent",
                "(PlacementId IS NULL) <> (AdRequestId IS NULL)"));
            entity.HasOne(item => item.Placement).WithMany(item => item.Photos).HasForeignKey(item => item.PlacementId);
            entity.HasOne(item => item.AdRequest).WithMany(item => item.Photos).HasForeignKey(item => item.AdRequestId);
        });

        builder.Entity<PlacementOffer>(entity =>
        {
            entity.HasOne<AdRequest>().WithMany().HasForeignKey(item => item.RequestId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<Placement>().WithMany().HasForeignKey(item => item.PlacementId).OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(item => new { item.RequestId, item.PlacementId })
                .IsUnique().HasFilter("Status = 'pending'");
            entity.HasIndex(item => item.AdvertiserId);
            entity.HasIndex(item => item.PublisherId);
        });

        builder.Entity<PlacementDeal>()
            .HasOne(item => item.Offer).WithOne().HasForeignKey<PlacementDeal>(item => item.Id)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
