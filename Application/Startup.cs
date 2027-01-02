using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using RIAPP.DataService.Core.CodeGen;
using RIAPP.Messaging;
using RIAPP.DataService.Utils;
using RIAppDemo.BLL.DataServices.Config;
using RIAppDemo.BLL.DataServices.Archive;
using RIAPP.DataService.Core.Config;
using RIAppDemo.BLL.Utils;
using RIAppDemo.Services;
using RIAppDemo.Utils;
using System;
using System.IO;
using System.Security.Claims;

namespace AngularTest
{
    public class Startup
    {
        private readonly IWebHostEnvironment _env;

        public Startup(IConfiguration configuration, IWebHostEnvironment env)
        {
            Configuration = configuration;
            _env = env;
        }

        public IConfiguration Configuration { get; }

        public void ConfigureServices(IServiceCollection services)
        {
            services.AddControllersWithViews();

            services.AddLogging(logging =>
            {
                logging.AddFile(options =>
                {
                    Configuration.GetSection("FileLoggingOptions").Bind(options);
                    if (!string.IsNullOrWhiteSpace(options.LogDirectory) && !Path.IsPathRooted(options.LogDirectory))
                    {
                        options.LogDirectory = Path.GetFullPath(Path.Combine(_env.ContentRootPath, options.LogDirectory));
                    }
                });
            });

            services.AddHttpContextAccessor();
            services.AddScoped<ArchivePersona>();

            services.AddScoped<IHostAddrService, HostAddrService>();

            services.AddSingleton<IPathService, PathService>();

            services.AddResponseCaching();

            services.AddAuthorization(options =>
            {
                options.AddPolicy("RequireUpdateRights", policy => policy.RequireClaim("Permission", "CanUpdate"));
            });

            #region Local Functions
            ClaimsPrincipal getCurrentUser(IServiceProvider sp)
            {
                if (sp.GetService<Microsoft.AspNetCore.Http.IHttpContextAccessor>()?.HttpContext != null &&
                    sp.GetRequiredService<ArchivePersona>() is { Enabled:true } persona)
                    return persona.Principal();
                ClaimsPrincipal basicPrincipal = new ClaimsPrincipal(
                 new ClaimsIdentity(
                     new Claim[] {
                        new Claim("Permission", "CanUpdate"),
                        new Claim(ClaimTypes.Role, "Admins"),
                        new Claim(ClaimTypes.Role,  "Users"),
                        new Claim(ClaimTypes.Name, "DUMMY_USER"),
                        new Claim(ClaimTypes.NameIdentifier, "DUMMY_USER Basic")
                   },
                         "Basic"));

                ClaimsPrincipal validUser = basicPrincipal;

                ClaimsIdentity bearerIdentity = new ClaimsIdentity(
                        new Claim[] {
                        new Claim("Permission", "CupBearer"),
                        new Claim(ClaimTypes.Role, "Token"),
                        new Claim(ClaimTypes.Name, "DUMMY_USER"),
                        new Claim(ClaimTypes.NameIdentifier, "DUMMY_USER Bear")},
                            "Bearer");

                validUser.AddIdentity(bearerIdentity);

                return validUser;
            }
            ;
            #endregion

            services.AddSingleton<ICodeGenConfig, CodeGenConfig>();
            services.AddSingleton<ISerializer, Serializer>();

            services.AddFolderBrowser((options) =>
            {
                options.GetUser = getCurrentUser;
            });

            services.AddRIAppDemoService((options) =>
            {
                options.GetUser = getCurrentUser;
                options.ConnectionString = Configuration[$"ConnectionStrings:DBConnectionStringADW"];
            });

            services.AddSingleton(_ => Npgsql.NpgsqlDataSource.Create(
                Configuration.GetConnectionString("DBConnectionStringADW")));
            services.AddSingleton<IMessageBus, MessageBus>();
            services.AddSingleton<IArchiveNotifier, ArchiveNotifier>();
            services.AddScoped<ArchiveFileRoots>();
            services.AddKeyedSingleton<RIAPP.DataService.Core.Types.IPageProvider, RIAPP.DataService.PostgreSQL.PostgresPageProvider>(
                (typeof(ArchiveService), "ReadRows"));
            services.AddSingleton<ArchiveActivity>();
            services.AddHostedService<ArchiveWorker>();
            services.AddDomainService<ArchiveSchemaService>(options => options.UserFactory = getCurrentUser);
            services.AddDomainService<ArchiveService>(options => options.UserFactory = getCurrentUser);

            services.AddDynamicDemoService((options) =>
            {
                options.GetUser = getCurrentUser;
            });

        }

        // This method gets called by the runtime. Use this method to configure the HTTP request pipeline.
        public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
        {
            if (env.IsDevelopment())
            {
                app.UseDeveloperExceptionPage();
            }
            else
            {
                app.UseExceptionHandler("/Error");
                // The default HSTS value is 30 days. You may want to change this for production scenarios, see https://aka.ms/aspnetcore-hsts.
                app.UseHsts();
            }

            app.UseHttpsRedirection();
            app.UseStaticFiles(new StaticFileOptions()
            {
                OnPrepareResponse = (context) =>
                {
                    context.Context.Response.Headers["Cache-Control"] = Configuration["StaticFiles:Headers:Cache-Control"];
                }
            });

            app.UseRouting();


            app.UseAuthentication();
            app.UseAuthorization();

            app.UseEndpoints(endpoints =>
            {
                endpoints.MapControllerRoute(
                    name: "default",
                    pattern: "{controller}/{action=Index}/{id?}");
            });
        }
    }
}
