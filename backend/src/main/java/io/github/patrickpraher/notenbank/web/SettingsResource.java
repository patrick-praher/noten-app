package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.SettingsApi;
import io.github.patrickpraher.notenbank.api.model.PieceSettings;
import io.github.patrickpraher.notenbank.api.model.UserPreferences;
import io.github.patrickpraher.notenbank.service.SettingsService;

import java.util.UUID;

public class SettingsResource implements SettingsApi {

    private final SettingsService settings;

    public SettingsResource(SettingsService settings) {
        this.settings = settings;
    }

    @Override
    public PieceSettings getPieceSettings(UUID pieceId) {
        return settings.forPiece(pieceId);
    }

    @Override
    public PieceSettings savePieceSettings(UUID pieceId, PieceSettings pieceSettings) {
        return settings.saveForPiece(pieceId, pieceSettings);
    }

    @Override
    public UserPreferences getPreferences() {
        return settings.preferences();
    }

    @Override
    public UserPreferences savePreferences(UserPreferences userPreferences) {
        return settings.savePreferences(userPreferences);
    }
}
