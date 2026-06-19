package rma.project.rma.dto;

import java.math.BigDecimal;

public record MineralOptionResponse(Long id, String name, String unit, BigDecimal price) {}
