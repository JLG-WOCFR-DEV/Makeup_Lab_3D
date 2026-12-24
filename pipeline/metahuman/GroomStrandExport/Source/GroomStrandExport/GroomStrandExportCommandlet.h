#pragma once

#include "Commandlets/Commandlet.h"
#include "GroomStrandExportCommandlet.generated.h"

/**
 * -run=GroomStrandExport -Out=<dossier> -Grooms=<nom>=<chemin d'asset>+<nom>=<chemin d'asset>
 * Écrit <nom>.strands (voir README) et <nom>.json. Aucun asset n'est modifié ni enregistré.
 */
UCLASS()
class UGroomStrandExportCommandlet : public UCommandlet
{
	GENERATED_BODY()

public:
	virtual int32 Main(const FString& Params) override;
};
