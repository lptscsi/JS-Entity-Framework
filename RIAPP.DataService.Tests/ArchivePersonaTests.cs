using RIAppDemo.Services;
using RIAPP.DataService.Core.Types;
using Xunit;

namespace RIAPP.DataService.Tests;

public class ArchivePersonaTests
{
    [Theory]
    [InlineData("Download",ArchiveRole.Reader)]
    [InlineData("History",ArchiveRole.Reader)]
    [InlineData("Upload",ArchiveRole.Editor)]
    [InlineData("Upgrade",ArchiveRole.Archivist)]
    [InlineData("Job",ArchiveRole.Administrator)]
    [InlineData("SaveDraft",ArchiveRole.Administrator)]
    [InlineData("Publish",ArchiveRole.Administrator)]
    [InlineData("Preview",ArchiveRole.Administrator)]
    public void RequiredRoleForCustomOperations(string action, ArchiveRole required) =>
        Assert.Equal(required,ArchivePersona.Required(action,false,null));

    [Fact]
    public void StrongestMutationGovernsEntireBatch()
    {
        ChangeSetRequest changes=new() { dbSets=[
            new(){dbSetName="Link2",rows=[new(){changeType=ChangeType.Deleted}]},
            new(){dbSetName="Entity3",rows=[new(){changeType=ChangeType.Updated}]}
        ]};
        Assert.Equal(ArchiveRole.Editor,ArchivePersona.Required("Save",false,changes));
        changes.dbSets[1].rows.Add(new(){changeType=ChangeType.Deleted});
        Assert.Equal(ArchiveRole.Archivist,ArchivePersona.Required("Save",false,changes));
        Assert.Equal(ArchiveRole.Administrator,ArchivePersona.Required("Save",true,changes));
    }
}
