using RIAPP.DataService.Core.CodeGen;
using RIAPP.DataService.Core.Types;
using System;
using RIAPP.DataService.Utils;
using Xunit;

namespace RIAPP.DataService.Tests;

public class EnumFieldTests
{
    public enum Mode { None, UseOnlyFirstN, ExcludeFirstN }

    public class Rule
    {
        public Mode Numeric { get; set; }
        public Mode Named { get; set; }
        public Mode? Optional { get; set; }
        public Mode? OptionalNumeric { get; set; }
        public string Label { get; set; }
    }

    [Flags]
    public enum Options { None = 0, First = 1, Alias = First, Second = 2, Both = 3, Other = 4 }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("1")]
    [InlineData("none")]
    [InlineData("Missing")]
    [InlineData(" None")]
    [InlineData("None, UseOnlyFirstN")]
    public void RejectsInvalidNames(string name)
    {
        var field = new Field { fieldName = nameof(Rule.Named), dataType = DataType.String };
        var error = Assert.Throws<FormatException>(() => converter.DeserializeField(typeof(Mode), field, name));
        Assert.Contains(field.fieldName, error.Message);
    }

    [Fact]
    public void OnlyDeclaredFlagCombinationsAndAliasesAreSupported()
    {
        var field = new Field { fieldName = "Flags", dataType = DataType.String };
        Assert.Equal(Options.First, converter.DeserializeField(typeof(Options), field, "Alias"));
        Assert.Equal("Both", converter.SerializeField(typeof(Options), field, Options.Both));
        Assert.Throws<FormatException>(() => converter.DeserializeField(typeof(Options), field, "First, Second"));
        Assert.Throws<FormatException>(() => converter.SerializeField(typeof(Options), field, Options.Other | Options.First));
    }

    [Theory]
    [InlineData(nameof(Rule.Numeric), DataType.Integer, false, "number")]
    [InlineData(nameof(Rule.OptionalNumeric), DataType.Integer, true, "number | null")]
    [InlineData(nameof(Rule.Named), DataType.String, false, "'None' | 'UseOnlyFirstN' | 'ExcludeFirstN'")]
    [InlineData(nameof(Rule.Optional), DataType.String, true, "'None' | 'UseOnlyFirstN' | 'ExcludeFirstN' | null")]
    [InlineData(nameof(Rule.Label), DataType.String, false, "string")]
    public void GeneratesFieldSpecificTypes(string name, DataType type, bool nullable, string expected)
    {
        var set = new DbSetInfo("Rules") { _EntityType = typeof(Rule) };
        var field = new Field { fieldName = name, dataType = type, isNullable = nullable };
        Assert.Equal(expected, TypeScriptHelper.GetFieldDataType(set, field));
    }

    private readonly ValueConverter<TestService> converter = new(new TestService.Serializer());

    [Theory]
    [InlineData(nameof(Rule.Numeric), DataType.Integer)]
    [InlineData(nameof(Rule.Named), DataType.String)]
    [InlineData(nameof(Rule.Optional), DataType.String)]
    [InlineData(nameof(Rule.OptionalNumeric), DataType.Integer)]
    public void RoundTrip(string name, DataType type)
    {
        var helper = new DataHelper<TestService>(new TestService.Serializer(), converter);
        var property = typeof(Rule).GetProperty(name);
        var field = new Field { fieldName = name, dataType = type, isNullable = property.PropertyType == typeof(Mode?) };
        var row = new Rule();
        foreach (var mode in new[] { Mode.None, Mode.UseOnlyFirstN, Mode.ExcludeFirstN, Mode.None })
        {
            string wire = type == DataType.String ? mode.ToString() : mode.ToString("D");
            property.SetValue(row, mode);
            Assert.Equal(wire, helper.SerializeField(row, field));
            row = new Rule();
            PropHelper.SetFieldValue(row, name, field, wire, converter);
            Assert.Equal(mode, property.GetValue(row));
        }
        if (field.isNullable)
        {
            PropHelper.SetFieldValue(row, name, field, null, converter);
            Assert.Null(property.GetValue(row));
            Assert.Null(helper.SerializeField(row, field));
        }
    }
}
