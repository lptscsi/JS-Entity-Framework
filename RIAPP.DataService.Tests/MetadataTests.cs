using Microsoft.EntityFrameworkCore;
using RIAPP.DataService.EFCore.Utils;
using Xunit;

namespace RIAPP.DataService.Tests;

public class MetadataTests
{
    private sealed class Parent
    {
        public int A { get; set; }
        public int Z { get; set; }
        public Address Home { get; set; }
        public Address Office { get; set; }
        public List<Child> Children { get; } = [];
    }

    private sealed class Address
    {
        public Parent Owner { get; set; }
        public string Name { get; set; }
        public Location Point { get; set; }
    }

    private sealed class Location
    {
        public int X { get; set; }
    }

    private sealed class Child
    {
        public int Id { get; set; }
        public Parent Parent { get; set; }
        public Parent Other { get; set; }
    }

    private sealed class Context : DbContext
    {
        protected override void OnConfiguring(DbContextOptionsBuilder options) => options.UseNpgsql("Host=localhost");

        protected override void OnModelCreating(ModelBuilder builder)
        {
            var parent = builder.Entity<Parent>();
            parent.HasKey(p => new { p.Z, p.A });
            foreach (var name in new[] { "Home", "Office" })
            {
                var address = parent.OwnsOne<Address>(name);
                address.WithOwner(a => a.Owner);
                address.OwnsOne(a => a.Point).ToTable(name + "Points");
            }
            builder.Entity<Child>().HasOne(c => c.Parent).WithMany(p => p.Children);
            builder.Entity<Child>().HasOne(c => c.Other).WithMany();
        }
    }

    [Fact]
    public void DraftRespectsKeyOrderOwnershipAndSelection()
    {
        using var db = new Context();
        using var service = new TestService(db);
        var draft = service.Draft(typeof(Parent), typeof(Child));
        Assert.Equal(2, draft.DbSets.Count);
        var parent = draft.DbSets.Single(s => s.dbSetName == "Parent");
        Assert.Equal(["Z", "A"], parent.GetPKFields().Select(f => f.fieldName));
        var home = parent.fieldInfos.Single(f => f.fieldName == "Home");
        Assert.Contains(home.nested.Single(f => f.fieldName == "Point").nested, f => f.fieldName == "X");
        Assert.DoesNotContain(home.nested, f => f.fieldName == "Owner");
        Assert.Contains(draft.Associations, a => a.name == "Children_Parent");
        var oneWay = draft.Associations.Single(a => a.name == "Parent_Child_Other");
        Assert.Null(oneWay.parentToChildrenName);
        Assert.Equal(["Z", "A"], oneWay.fieldRels.Select(f => f.parentField));
        Assert.Empty(service.Draft(typeof(Child)).Associations);
    }

    [Fact]
    public void VisitsOnlyPresentOwnedReferencesOnce()
    {
        using var db = new Context();
        static Parent Make(int value) => new()
        {
            Z = 1, A = 2,
            Home = new() { Point = new() { X = value } },
            Office = new() { Point = new() { X = value } }
        };
        var current = Make(2);
        var original = Make(1);
        current.Children.Add(new Child { Id = 3, Parent = current });
        var entry = db.Attach(current);
        List<object> visits = [];
        EntityUpdateHelper._SetRootValues(entry, original, (target, _) => visits.Add(target.Entity));
        Assert.Equal(5, visits.Distinct().Count());
        Assert.Equal(5, visits.Count);
        entry.SetOriginalValues(original);
        Assert.Equal(1, db.Entry(current.Office.Point).OriginalValues["X"]);
        Assert.Equal(2, current.Office.Point.X);
        var child = db.Entry(current.Children.Single());
        EntityUpdateHelper._SetRootValues(child, new Child { Id = 3, Parent = original }, (target, _) => Assert.IsType<Child>(target.Entity));
        Assert.Equal(EntityState.Unchanged, child.State);
        original.Office = null;
        visits.Clear();
        EntityUpdateHelper._SetRootValues(entry, original, (target, _) => visits.Add(target.Entity));
        Assert.Equal(3, visits.Count);
        var empty = db.Attach(new Parent { A = 4, Z = 5 });
        var supplied = Make(5);
        supplied.Z = 5;
        supplied.A = 4;
        empty.SetOriginalValues(supplied);
        Assert.Null(empty.Entity.Home);
    }
}
