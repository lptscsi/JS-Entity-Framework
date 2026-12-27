using RIAPP.DataService.Annotations;
using RIAPP.DataService.Annotations.CodeGen;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.CodeGen;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using Xunit;

namespace RIAPP.DataService.Tests;

public class EnumGenerationTests
{
    [TypeName("Access"), Comment(Text = "Folder permissions")]
    public enum Role : short { Input = 0, Output = 7 }

    public class Folder
    {
        public Role Role { get; set; }
        public Role? Optional { get; set; }
        public Role[] Roles { get; set; }
    }

    public class Envelope
    {
        public Folder Folder { get; set; }
    }

    [TypeName("AccessEnum")]
    public class Conflict { }

    public class Operations
    {
        [Invoke]
        public Task<Role> Echo(Role role) => Task.FromResult(role);
    }

    [Fact]
    public void UsesNumericEnumInMethodSignatures()
    {
        var serializer = new TestService.Serializer();
        var converter = new ValueConverter<TestService>(serializer);
        var helper = new DataHelper<TestService>(serializer, converter);
        var metadata = new RunTimeMetadataBuilder(typeof(Operations), new DesignTimeMetadata(), helper, converter).Build();
        var script = new TypeScriptHelper(serializer, helper, converter, metadata, "./runtime", [typeof(Role)]).CreateTypeScript();
        Assert.Contains("role: AccessEnum;", script);
        Assert.Contains("Promise<AccessEnum>", script);
    }

    private readonly DotNet2TS mapper = new(new ValueConverter<TestService>(new TestService.Serializer()), null);

    [Fact]
    public void RegistersOnePairForDirectAndNestedReferences()
    {
        Assert.Equal("AccessEnum", mapper.RegisterType(typeof(Role)));
        Assert.Equal("IFolder", mapper.RegisterType(typeof(Folder)));
        Assert.Equal("AccessEnum[]", mapper.RegisterType(typeof(IEnumerable<Role>)));
        Assert.Equal("(AccessEnum | null)[]", mapper.RegisterType(typeof(Role?[])));
        Assert.True(mapper.IsTypeNameRegistered("Access"));
        Assert.True(mapper.IsTypeNameRegistered("AccessEnum"));
        string script = mapper.GetInterfaceDeclarations();
        Assert.Single(script.Split('\n'), line => line.Trim() == "export enum AccessEnum");
        Assert.Single(script.Split('\n'), line => line.Trim() == "export type Access = keyof typeof AccessEnum;");
        Assert.Contains("Folder permissions", script);
        Assert.Contains("Input=0", script);
        Assert.Contains("Output=7", script);
        Assert.Contains("Role:AccessEnum;", script);
        Assert.Contains("Optional:AccessEnum | null;", script);
        Assert.Contains("Roles:AccessEnum[];", script);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void RejectsConflictingRuntimeNames(bool enumFirst)
    {
        mapper.RegisterType(enumFirst ? typeof(Role) : typeof(Conflict));
        Assert.Throws<InvalidOperationException>(() => mapper.RegisterType(enumFirst ? typeof(Conflict) : typeof(Role)));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void UsesRegisteredNamesOrLiteralFallback(bool proxy)
    {
        var set = new DbSetInfo("Items") { _EntityType = typeof(Envelope) };
        var group = new Field { fieldName = "Folder", fieldType = FieldType.Object };
        var field = new Field { fieldName = "Optional", dataType = DataType.String, isNullable = true };
        field.SetFullName("Folder.Optional");
        group.nested.Add(field);
        foreach (string expected in new[] { "'Input' | 'Output' | null", "Access | null" })
        {
            Assert.Equal(expected, TypeScriptHelper.GetFieldDataType(set, field, mapper));
            var builder = new ComplexTypeBuilder(mapper) { UseComplexPropertyProxies = proxy };
            builder.CreateComplexType(set, group, 0);
            Assert.Contains(expected, builder.GetComplexTypes());
            mapper.RegisterType(typeof(Role));
        }
        field.dataType = DataType.Integer;
        Assert.Equal("number | null", TypeScriptHelper.GetFieldDataType(set, field, mapper));
    }
}
