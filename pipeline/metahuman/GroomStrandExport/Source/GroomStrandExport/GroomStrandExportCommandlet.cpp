#include "GroomStrandExportCommandlet.h"

#include "Dom/JsonObject.h"
#include "GroomAsset.h"
#include "HAL/FileManager.h"
#include "HairStrandsDatas.h"
#include "Misc/FileHelper.h"
#include "Misc/Parse.h"
#include "Misc/Paths.h"
#include "Modules/ModuleManager.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"
#include "Serialization/MemoryWriter.h"
#include "UObject/StrongObjectPtr.h"

IMPLEMENT_MODULE(FDefaultModuleImpl, GroomStrandExport);
DEFINE_LOG_CATEGORY_STATIC(LogGroomStrandExport, Log, All);

namespace
{
	/** « GRM1 » en petit-boutiste. */
	constexpr uint32 Magic = 0x314D5247;

	bool ExportGroom(const FString& Name, const FString& AssetPath, const FString& Directory)
	{
		const FString Target = Directory / (Name + TEXT(".strands"));
		if (IFileManager::Get().FileExists(*Target))
		{
			UE_LOG(LogGroomStrandExport, Error, TEXT("%s existe déjà, non écrasé."), *Target);
			return false;
		}
		TStrongObjectPtr<UGroomAsset> Groom(LoadObject<UGroomAsset>(nullptr, *AssetPath));
		if (!Groom)
		{
			UE_LOG(LogGroomStrandExport, Error, TEXT("Groom introuvable : %s"), *AssetPath);
			return false;
		}
		const FHairDescriptionGroups& Groups = Groom->GetHairDescriptionGroups();
		TArray<uint16> Counts;
		TArray<uint8> GroupOf;
		TArray<FIntVector> Clumps;
		TArray<FVector2f> RootUVs;
		TArray<FVector3f> Positions;
		TArray<float> Radii;
		TArray<TSharedPtr<FJsonValue>> GroupReports;
		for (int32 G = 0; G < Groups.HairGroups.Num(); ++G)
		{
			const FHairStrandsRawDatas& Data = Groups.HairGroups[G].Strands;
			const uint32 Curves = Data.StrandsCurves.Num();
			const bool bRadius = Data.StrandsPoints.PointsRadius.Num() == Data.StrandsPoints.PointsPosition.Num();
			const bool bClumps = Data.StrandsCurves.ClumpIDs.Num() == static_cast<int32>(Curves);
			const bool bRootUV = Data.StrandsCurves.CurvesRootUV.Num() == static_cast<int32>(Curves);
			// CurvesOffset n'est rempli qu'à la construction du rendu : les points bruts se suivent dans l'ordre des courbes.
			uint32 Offset = 0;
			for (uint32 C = 0; C < Curves; ++C)
			{
				const uint16 Count = Data.StrandsCurves.CurvesCount[C];
				Counts.Add(Count);
				GroupOf.Add(static_cast<uint8>(G));
				Clumps.Add(bClumps ? Data.StrandsCurves.ClumpIDs[C] : FIntVector(-1));
				RootUVs.Add(bRootUV ? Data.StrandsCurves.CurvesRootUV[C] : FVector2f(-1));
				for (uint32 P = 0; P < Count; ++P)
				{
					Positions.Add(Data.StrandsPoints.PointsPosition[Offset + P]);
					Radii.Add(bRadius ? Data.StrandsPoints.PointsRadius[Offset + P] : 0.f);
				}
				Offset += Count;
			}
			if (Offset != static_cast<uint32>(Data.StrandsPoints.PointsPosition.Num()))
			{
				UE_LOG(LogGroomStrandExport, Error, TEXT("%s : %u points décrits pour %d."), *Name, Offset, Data.StrandsPoints.PointsPosition.Num());
				return false;
			}
			const FHairGroupInfo& Info = Groups.HairGroups[G].Info;
			TSharedRef<FJsonObject> Entry = MakeShared<FJsonObject>();
			Entry->SetNumberField(TEXT("group"), G);
			Entry->SetNumberField(TEXT("groupID"), Info.GroupID);
			Entry->SetStringField(TEXT("groupName"), Info.GroupName.ToString());
			Entry->SetNumberField(TEXT("strands"), Curves);
			Entry->SetNumberField(TEXT("points"), Data.StrandsPoints.PointsPosition.Num());
			Entry->SetNumberField(TEXT("guides"), Groups.HairGroups[G].Guides.StrandsCurves.Num());
			Entry->SetBoolField(TEXT("clumps"), bClumps);
			Entry->SetBoolField(TEXT("rootUV"), bRootUV);
			GroupReports.Add(MakeShared<FJsonValueObject>(Entry));
		}
		if (!Counts.Num())
		{
			UE_LOG(LogGroomStrandExport, Error, TEXT("Aucune courbe dans %s"), *AssetPath);
			return false;
		}
		TArray<uint8> Bytes;
		FMemoryWriter Writer(Bytes);
		uint32 Header[4] = { Magic, static_cast<uint32>(Counts.Num()), static_cast<uint32>(Positions.Num()), static_cast<uint32>(Groups.HairGroups.Num()) };
		Writer.Serialize(Header, sizeof(Header));
		Writer.Serialize(Positions.GetData(), Positions.Num() * sizeof(FVector3f));
		Writer.Serialize(Radii.GetData(), Radii.Num() * sizeof(float));
		Writer.Serialize(RootUVs.GetData(), RootUVs.Num() * sizeof(FVector2f));
		Writer.Serialize(Clumps.GetData(), Clumps.Num() * sizeof(FIntVector));
		Writer.Serialize(Counts.GetData(), Counts.Num() * sizeof(uint16));
		Writer.Serialize(GroupOf.GetData(), GroupOf.Num());
		if (!FFileHelper::SaveArrayToFile(Bytes, *Target))
		{
			return false;
		}
		TSharedRef<FJsonObject> Report = MakeShared<FJsonObject>();
		Report->SetStringField(TEXT("asset"), Groom->GetPathName());
		Report->SetNumberField(TEXT("strands"), Counts.Num());
		Report->SetNumberField(TEXT("points"), Positions.Num());
		Report->SetNumberField(TEXT("bytes"), Bytes.Num());
		Report->SetArrayField(TEXT("groups"), GroupReports);
		FString Text;
		FJsonSerializer::Serialize(Report, TJsonWriterFactory<>::Create(&Text));
		FFileHelper::SaveStringToFile(Text, *(Directory / (Name + TEXT(".json"))), FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM);
		UE_LOG(LogGroomStrandExport, Display, TEXT("GROOM_EXPORTED %s : %d mèches, %d points"), *Name, Counts.Num(), Positions.Num());
		return true;
	}
}

int32 UGroomStrandExportCommandlet::Main(const FString& Params)
{
	FString Directory, List;
	if (!FParse::Value(*Params, TEXT("Out="), Directory) || !FParse::Value(*Params, TEXT("Grooms="), List))
	{
		UE_LOG(LogGroomStrandExport, Error, TEXT("Usage : -Out=<dossier> -Grooms=<nom>=<asset>+…"));
		return 1;
	}
	IFileManager::Get().MakeDirectory(*Directory, true);
	TArray<FString> Entries;
	List.ParseIntoArray(Entries, TEXT("+"));
	int32 Failures = 0;
	for (const FString& Entry : Entries)
	{
		FString Name, Path;
		if (!Entry.Split(TEXT("="), &Name, &Path) || !ExportGroom(Name, Path, Directory))
		{
			++Failures;
		}
	}
	return Failures ? 2 : 0;
}
