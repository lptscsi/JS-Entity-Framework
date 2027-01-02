using System.ComponentModel;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Maps one principal key field to a dependent foreign key field.</summary>
    public class FieldRel
    {
        /// <summary>Names the key field on the parent set.</summary>
        public string parentField { get; set; }

        /// <summary>Names the corresponding reference field on the child set.</summary>
        public string childField { get; set; }
    }


    /// <summary>Describes how two entity sets are related.</summary>
    public class Association
    {
        public string childQuery { get; set; }
        public string targetSet { get; set; }
        public string direction { get; set; }
        /// <summary>Identifies the relationship in submitted links.</summary>
        public string name { get; set; }

        /// <summary>Names the set containing the principal rows.</summary>
        public string parentDbSetName { get; set; }

        /// <summary>Names the set containing dependent rows.</summary>
        public string childDbSetName { get; set; }

        /// <summary>Names the reference from a child to its parent, if present.</summary>
        public string childToParentName { get; set; }

        /// <summary>Names the parent's navigation to its children, if present.</summary>
        public string parentToChildrenName { get; set; }

        /// <summary>Specifies how deletion affects dependent rows.</summary>
        public DeleteAction onDeleteAction { get; set; }

        /// <summary>Pairs principal fields with the corresponding foreign key fields.</summary>
        [DesignerSerializationVisibility(DesignerSerializationVisibility.Content)]
        public FieldRelList fieldRels { get; } = [];
    }
}
