using Microsoft.EntityFrameworkCore;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Text;
using ValidationException = System.ComponentModel.DataAnnotations.ValidationException;

namespace RIAPP.DataService.EFCore.Utils
{
    /// <summary>Applies DataAnnotations validation to pending EF Core changes.</summary>
    public static class EntityValidateHelper
    {
        /// <summary>Validates added and modified entities using the domain service provider and combines validation failures.</summary>
        /// <typeparam name="TDB">EF Core context used by the domain service.</typeparam>
        /// <param name="domainService">Domain service handling the request.</param>
        /// <exception cref="ValidationException">One or more tracked entities fail DataAnnotations validation.</exception>
        public static void ValidateEntities<TDB>(this EFDomainService<TDB> domainService)
             where TDB : DbContext
        {
            IEnumerable<Microsoft.EntityFrameworkCore.ChangeTracking.EntityEntry> entries = from e in domainService.DB.ChangeTracker.Entries()
                                                                                            where e.State == EntityState.Added
                                                                                                || e.State == EntityState.Modified
                                                                                            select e;

            Dictionary<object, object> items = [];
            StringBuilder sb = new();

            foreach (Microsoft.EntityFrameworkCore.ChangeTracking.EntityEntry entry in entries)
            {
                object entity = entry.Entity;
                ValidationContext validationContext = new(entity, domainService.ServiceContainer.ServiceProvider, items);
                List<ValidationResult> results = [];

                if (Validator.TryValidateObject(entity, validationContext, results, true) == false)
                {
                    foreach (ValidationResult result in results)
                    {
                        if (result != ValidationResult.Success)
                        {
                            if (sb.Length > 0)
                            {
                                sb.AppendLine();
                            }

                            sb.AppendFormat("Entity of type \"{0}\" in state \"{1}\" has validation errors:",
                            entity.GetType().Name, entry.State);
                            sb.AppendLine(result.ErrorMessage);
                        }
                    }
                }
            }

            if (sb.Length > 0)
            {
                throw new ValidationException(sb.ToString());
            }
        }
    }
}
