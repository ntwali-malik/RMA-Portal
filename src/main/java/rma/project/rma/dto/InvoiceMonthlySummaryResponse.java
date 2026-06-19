package rma.project.rma.dto;

import java.util.List;

public record InvoiceMonthlySummaryResponse(List<InvoiceTraderSummaryResponse> traders) {}
