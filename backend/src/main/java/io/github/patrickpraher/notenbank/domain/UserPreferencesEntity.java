package io.github.patrickpraher.notenbank.domain;

import io.quarkus.hibernate.orm.panache.PanacheEntityBase;
import jakarta.persistence.*;

import java.time.Instant;

/** A user's defaults for viewing pieces. Null columns mean "built-in default". */
@Entity
@Table(name = "user_preferences")
public class UserPreferencesEntity extends PanacheEntityBase {

    @Id
    public String owner;

    @Column(name = "display_mode", length = 6)
    public String displayMode;
    @Column(name = "auto_fullscreen")
    public Boolean autoFullscreen;
    @Column(name = "chord_font_size")
    public Float chordFontSize;
    @Column(name = "chord_columns")
    public Integer chordColumns;
    @Column(length = 6)
    public String diagrams;
    @Column(name = "large_diagrams")
    public Boolean largeDiagrams;

    @Column(name = "night_mode")
    public Boolean nightMode;

    @Column(name = "left_handed")
    public Boolean leftHanded;
    @Column(name = "easy_f")
    public Boolean easyF;
    @Column(name = "updated_at", nullable = false)
    public Instant updatedAt;
}
