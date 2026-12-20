// Контекст EF Core: таблицы SQLite, внешние ключи, индексы и ограничения целостности.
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

    public DbSet<DealMessage> DealMessages => Set<DealMessage>();
    public DbSet<DealSubmission> DealSubmissions => Set<DealSubmission>();
    public DbSet<DealSubmissionPhoto> DealSubmissionPhotos => Set<DealSubmissionPhoto>();
    public DbSet<DealReview> DealReviews => Set<DealReview>();
    public DbSet<PortfolioEntry> PortfolioEntries => Set<PortfolioEntry>();
    public DbSet<SharedPhoto> SharedPhotos => Set<SharedPhoto>();

    public DbSet<UserFollow> Follows => Set<UserFollow>();
    public DbSet<WorkspaceNotification> Notifications => Set<WorkspaceNotification>();

    public DbSet<UserBlock> UserBlocks => Set<UserBlock>();
    public DbSet<ModerationReport> ModerationReports => Set<ModerationReport>();
    public DbSet<ModerationAction> ModerationActions => Set<ModerationAction>();
    public DbSet<SupportTicket> SupportTickets => Set<SupportTicket>();

    // Здесь EF Core получает связи сущностей, ключи и правила целостности таблиц.
    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.Entity<SupportTicket>(entity =>
        {
            entity.HasIndex(item => item.Number).IsUnique();
            entity.HasIndex(item => item.Status);
            entity.HasOne(item => item.Owner).WithMany().HasForeignKey(item => item.OwnerId).OnDelete(DeleteBehavior.Restrict);
        });
        builder.Entity<SupportMessage>(entity =>
        {
            entity.HasOne(item => item.Ticket).WithMany(ticket => ticket.Messages).HasForeignKey(item => item.TicketId);
            entity.HasIndex(item => new { item.TicketId, item.CreatedAtUtc });
        });
        builder.Entity<SupportAttachment>(entity =>
        {
            entity.HasKey(item => item.PhotoId);
            entity.HasOne(item => item.Photo).WithOne().HasForeignKey<SupportAttachment>(item => item.PhotoId);
            entity.HasOne(item => item.Message).WithMany(message => message.Attachments).HasForeignKey(item => item.MessageId);
            entity.HasIndex(item => new { item.MessageId, item.Position }).IsUnique();
        });
        builder.Entity<SupportEvent>(entity =>
        {
            entity.HasOne(item => item.Ticket).WithMany(ticket => ticket.Events).HasForeignKey(item => item.TicketId);
            entity.HasIndex(item => new { item.TicketId, item.CreatedAtUtc });
        });
        builder.Entity<UserBlock>(entity =>
        {
            entity.HasKey(item => new { item.BlockerId, item.BlockedId });
            entity.HasOne<AppUser>().WithMany().HasForeignKey(item => item.BlockerId);
            entity.HasOne<AppUser>().WithMany().HasForeignKey(item => item.BlockedId);
        });
        builder.Entity<ModerationReport>(entity =>
        {
            entity.HasIndex(item => new { item.Status, item.CreatedAtUtc });
            entity.HasIndex(item => item.ReporterId);
            entity.HasIndex(item => item.TargetOwnerId);
        });
        builder.Entity<ModerationAction>().HasIndex(item => item.CreatedAtUtc);
        builder.Entity<PhoneChallenge>().HasKey(item => item.Number);
        builder.Entity<AppUser>().HasIndex(item => item.PhoneNumber).IsUnique()
            .HasFilter("PhoneNumberConfirmed = 1 AND PhoneNumber IS NOT NULL");

        builder.Entity<UserFollow>(entity =>
        {
            entity.HasKey(item => new { item.FollowerId, item.AuthorId });
            entity.HasOne(item => item.Author).WithMany().HasForeignKey(item => item.AuthorId);
            entity.HasOne<AppUser>().WithMany().HasForeignKey(item => item.FollowerId);
        });
        builder.Entity<WorkspaceNotification>(entity =>
        {
            entity.HasIndex(item => new { item.RecipientId, item.EventKey }).IsUnique();
            entity.HasIndex(item => new { item.RecipientId, item.IsRead });
            entity.HasOne<AppUser>().WithMany().HasForeignKey(item => item.RecipientId);
        });
        builder.Entity<PlacementAnnouncement>()
            .HasOne<Placement>().WithMany().HasForeignKey(item => item.PlacementId);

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

        builder.Entity<DealMessage>(entity =>
        {
            entity.HasIndex(item => new { item.DealId, item.Id });
            entity.HasIndex(item => new { item.DealId, item.SenderId, item.ClientId }).IsUnique();
            entity.HasOne<PlacementDeal>().WithMany().HasForeignKey(item => item.DealId);
            entity.HasOne(item => item.Sender).WithMany().HasForeignKey(item => item.SenderId);
        });
        builder.Entity<DealSubmission>(entity =>
        {
            entity.HasOne(item => item.Deal).WithMany().HasForeignKey(item => item.DealId);
            entity.HasOne(item => item.Photo).WithOne().HasForeignKey<DealSubmission>(item => item.PhotoId);
            entity.HasIndex(item => item.DealId).IsUnique().HasFilter("Decision IS NULL");
        });
        builder.Entity<DealSubmissionPhoto>(entity =>
        {
            entity.HasKey(item => item.PhotoId);
            entity.HasOne(item => item.Photo).WithOne().HasForeignKey<DealSubmissionPhoto>(item => item.PhotoId);
            entity.HasOne(item => item.Submission).WithMany(item => item.ExtraPhotos).HasForeignKey(item => item.SubmissionId);
            entity.HasIndex(item => new { item.SubmissionId, item.Position }).IsUnique();
        });
        builder.Entity<DealReview>(entity =>
        {
            entity.ToTable(table => table.HasCheckConstraint("CK_DealReview_Rating", "Rating BETWEEN 1 AND 5"));
            entity.HasKey(item => new { item.DealId, item.AuthorId });
            entity.HasIndex(item => item.RecipientId);
            entity.HasOne<PlacementDeal>().WithMany().HasForeignKey(item => item.DealId);
            entity.HasOne(item => item.Author).WithMany().HasForeignKey(item => item.AuthorId);
            entity.HasOne<AppUser>().WithMany().HasForeignKey(item => item.RecipientId);
        });
        builder.Entity<PortfolioEntry>(entity =>
        {
            entity.HasOne<AppUser>().WithMany().HasForeignKey(item => item.OwnerId);
            entity.HasOne(item => item.Photo).WithOne().HasForeignKey<PortfolioEntry>(item => item.PhotoId);
            entity.HasOne(item => item.Placement).WithMany().HasForeignKey(item => item.PlacementId)
                .OnDelete(DeleteBehavior.SetNull);
        });
    }
}
