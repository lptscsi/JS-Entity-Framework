using Microsoft.Extensions.DependencyInjection;
using RIAPP.DataService.Core.Config;
using RIAppDemo.BLL.Utils;
using System;
using System.Security.Claims;

namespace RIAppDemo.BLL.DataServices.Config
{
    /// <summary>Options for registering the dynamic metadata demo service.</summary>
    public class DynamicDataServiceOptions
    {
        public Func<IServiceProvider, ClaimsPrincipal> GetUser { get; set; }
    }

    /// <summary>Registers the dynamic metadata demo domain service and its JSON store.</summary>
    public static class DynamicDataServiceConfig
    {
        public static void AddDynamicDemoService(
            this IServiceCollection services,
            Action<DynamicDataServiceOptions> configure)
        {
            DynamicDataServiceOptions svcOptions = new();
            configure?.Invoke(svcOptions);
            if (svcOptions.GetUser == null)
            {
                throw new ArgumentNullException(nameof(svcOptions.GetUser), "A user factory is required.");
            }

            services.AddSingleton<DynamicStore>();
            services.AddDomainService<DynamicDataService>((options) =>
            {
                options.UserFactory = svcOptions.GetUser;
            });
        }
    }
}
