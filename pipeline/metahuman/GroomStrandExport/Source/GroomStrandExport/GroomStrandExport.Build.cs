using UnrealBuildTool;

public class GroomStrandExport : ModuleRules
{
	public GroomStrandExport(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PrivateDependencyModuleNames.AddRange(new string[] {
			"Core", "CoreUObject", "Engine", "HairStrandsCore", "MeshDescription", "Json"
		});
	}
}
