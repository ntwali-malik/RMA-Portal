package rma.project.rma.entity;

/**
 * PRIMARY — mining company sells to a mineral trader (billable on RMA monthly invoices).
 * LOCAL — mineral trader sells to another mineral trader (recorded only, not invoiced).
 */
public enum MineralSaleType {
	PRIMARY,
	LOCAL
}
